import { Injectable, computed, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { CompletionGroup, CompletionGroupKind, CompletionGroupsPage, MunicipalityApplyResult, MunicipalityDistanceScope, MunicipalityPreview, VehicleCompletionResult } from '../../domain/models/completion-groups';
import { Vehicle } from '../../domain/models/vehicles';
import { OperationsRepository } from '../../domain/repositories/operations.repositories';
import { VehiclesRepository } from '../../domain/repositories/vehicles.repositories';
import { GROUP_PAGE_SIZE, kmProblem, parseKm } from './group-completion.view';
import { OperationsFacade } from './operations.facade';
import { plural } from '../../shared/ui/plural';

const KINDS: readonly CompletionGroupKind[] = ['municipality', 'vehicle'];
/** Tope de municipios por petición del servidor. */
export const GROUP_MAX_ITEMS = 200;
/** El servidor invalidó la revisión: se pide otra antes de aplicar. */
const REVIEW_AGAIN_CODES: ReadonlySet<string> = new Set(['COMPLETION_PREVIEW_STALE', 'COMPLETION_TOKEN_EXPIRED', 'COMPLETION_TOKEN_INVALID']);

/** Lo elegido en una fila de vehículo (nada viene escrito de antemano). */
export interface VehicleDraft {
  readonly fuel: string;
  readonly configuration: string;
}

export interface VehicleRowOutcome {
  readonly message: string;
  readonly canEstimate: boolean;
}

/**
 * «Completar por grupos» (pestaña «Por completar» de Viajes): atajo para declarar los km por viaje de un municipio entero y para completar datos de los vehículos.
 *
 * - Las distancias las declara la empresa: ningún campo empieza con un valor y nada se propone ni se calcula aquí; el servidor cuenta, calcula en seco y aplica.
 * - Lo escrito se guarda por código de municipio (`drafts`), así que se conserva al paginar. Cambiar un valor descarta la vista previa: se aplica solo lo que se revisó.
 * - Dos pasos: «Vista previa» (no escribe) y «Aplicar a N viajes» con el token, que vive solo en memoria.
 */
@Injectable({ providedIn: 'root' })
export class GroupCompletionFacade {
  private readonly repository = inject(OperationsRepository);
  private readonly vehicles = inject(VehiclesRepository);
  private readonly operations = inject(OperationsFacade);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly confirm = inject(ConfirmService);
  private readonly registry = inject(ContextResetRegistry);

  /** `null`: el módulo está cerrado y se ve la lista de viajes. */
  readonly kind = signal<CompletionGroupKind | null>(null);
  readonly page = signal(1);
  readonly pageSize = signal(GROUP_PAGE_SIZE);
  readonly groups = this.registry.track(new ScopedResource<CompletionGroupsPage>());
  /** Km escritos por código de municipio, tal como se escribieron. */
  readonly drafts = signal<ReadonlyMap<string, string>>(new Map());
  readonly busy = signal(false);
  readonly preview = signal<MunicipalityPreview | null>(null);
  readonly result = signal<MunicipalityApplyResult | null>(null);
  readonly error = signal<AppError | null>(null);
  /** Hay que pedir otra vista previa antes de aplicar. */
  readonly stale = signal(false);
  /** Mensajes del servidor por código de municipio. */
  readonly serverErrors = signal<Readonly<Record<string, string>>>({});
  readonly announcement = signal('');

  /** Elecciones y resultados de las filas de vehículos, por clave de grupo. */
  readonly vehicleDrafts = signal<Readonly<Record<string, VehicleDraft>>>({});
  readonly vehicleBusy = signal<string | null>(null);
  readonly vehicleOutcomes = signal<Readonly<Record<string, VehicleRowOutcome>>>({});
  readonly vehicleErrors = signal<Readonly<Record<string, string>>>({});
  /** El vehículo cuyo diálogo de rendimiento está abierto. */
  readonly efficiencyVehicle = signal<Vehicle | null>(null);
  readonly efficiencyError = signal<AppError | null>(null);

  readonly open = computed(() => this.kind() !== null);
  readonly canComplete = computed(() => this.access.can('imports:create'));
  readonly canManageVehicles = computed(() => this.access.can('vehicles:manage'));
  readonly data = computed(() => this.groups.data());
  readonly totals = computed(() => this.data()?.totals ?? null);
  /** Tope de km que dice el servidor (el mismo para todos los municipios); `null` hasta que llega la primera página. */
  readonly limits = computed(() => ({ max: this.maxLimit() }));

  /** Solo lo que se escribió y es válido: lo único que se envía. */
  readonly filled = computed(() =>
    Array.from(this.drafts())
      .filter(([, text]) => text.trim() !== '' && kmProblem(text, this.limits()) === null)
      .map(([code, text]) => ({ municipalityCode: code, distanceKm: parseKm(text) as string })),
  );
  /** Mensaje de cada km escrito que no es válido (solo los no vacíos). */
  readonly problems = computed<Readonly<Record<string, string>>>(() => {
    const limits = this.limits();
    const out: Record<string, string> = {};

    for (const [code, text] of this.drafts()) {
      const problem = kmProblem(text, limits);

      if (problem) out[code] = problem;
    }

    return out;
  });
  readonly hasProblems = computed(() => Object.keys(this.problems()).length > 0);
  readonly canPreview = computed(() => this.canComplete() && !this.busy() && this.filled().length > 0 && !this.hasProblems());
  readonly canApply = computed(() => !!this.preview() && this.preview()!.totals.affected > 0 && !this.busy() && !this.stale());

  /** El tope de km que dijo el servidor en la última página de municipios (sirve también cuando se escribió en otra página). */
  private readonly maxLimit = signal<number | null>(null);
  private token: string | null = null;
  private reviewed: MunicipalityDistanceScope | null = null;

  constructor() {
    this.registry.track({ reset: () => this.clear() });
  }

  /** Lee `group` de la URL (solo vale en «Por completar»). No pide nada: `show` lo hace. */
  restore(params: { get(name: string): string | null }): void {
    const group = params.get('group') as CompletionGroupKind | null;

    if (params.get('view') === 'pending' && group && KINDS.includes(group) && this.canComplete()) this.kind.set(group);
  }

  show(kind: CompletionGroupKind = 'municipality'): void {
    if (!this.canComplete()) return;

    this.kind.set(kind);
    this.page.set(1);
    this.resetResults();
    this.load();
  }

  /** Vuelve a la lista de viajes (lo escrito se conserva mientras no se cambie de empresa). */
  close(): void {
    this.kind.set(null);
    this.resetResults();
  }

  setKind(kind: CompletionGroupKind): void {
    if (kind === this.kind()) return;

    this.kind.set(kind);
    this.page.set(1);
    this.resetResults();
    this.load();
  }

  setPage(page: number): void {
    const total = this.data()?.totalPages ?? 1;

    if (page < 1 || page > total || page === this.page()) return;

    this.page.set(page);
    this.load();
  }

  /** El tamaño de página sigue al alto de la ventana (nunca hay scroll); pedir el mismo no hace nada. */
  setPageSize(size: number): void {
    if (size === this.pageSize()) return;

    this.pageSize.set(size);
    this.page.set(1);

    if (this.open()) this.load();
  }

  /** Cambió la carga elegida en el filtro: la vista previa ya no corresponde, se vuelve a la primera página y se piden los grupos de esa carga. */
  discardScope(): void {
    if (!this.open()) return;

    this.resetResults();
    this.page.set(1);
    this.load();
  }

  load(): void {
    const organizationId = this.context.activeOrganizationId();
    const kind = this.kind();

    if (!organizationId || !kind) return this.groups.reset();

    this.groups.load(
      this.repository.completionGroups(organizationId, { kind, page: this.page(), pageSize: this.pageSize(), importFileId: this.operations.importFileId() }).pipe(
        tap((page) => {
          const max = page.items.find((group) => group.kind === 'municipality')?.form.max;

          if (max !== undefined && max !== null) this.maxLimit.set(max);
        }),
      ),
      { keepData: true },
    );
  }

  // ---------------------------------------------------------------- distancias por municipio

  draftOf(code: string): string {
    return this.drafts().get(code) ?? '';
  }

  setDraft(code: string, text: string): void {
    this.drafts.update((current) => {
      const next = new Map(current);

      if (text === '') next.delete(code);
      else next.set(code, text);

      return next;
    });
    this.discardReview();
    this.serverErrors.update((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== code)));
  }

  /** «Limpiar»: borra lo escrito en todas las páginas. */
  clearDrafts(): void {
    this.drafts.set(new Map());
    this.discardReview();
    this.result.set(null);
    this.error.set(null);
    this.serverErrors.set({});
  }

  /** Paso 1: el servidor cuenta y calcula en seco con TODO lo escrito (de cualquier página). No escribe. */
  requestPreview(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.canPreview()) return;

    const items = this.filled();

    if (items.length > GROUP_MAX_ITEMS) {
      this.error.set(new AppError('validation', 'COMPLETION_TOO_LARGE', 422, `Máximo ${GROUP_MAX_ITEMS} municipios por revisión: borra ${items.length - GROUP_MAX_ITEMS} y repite.`, null));

      return;
    }

    const scope: MunicipalityDistanceScope = { importFileId: this.operations.importFileId(), items };

    this.busy.set(true);
    this.discardReview();
    this.result.set(null);
    this.error.set(null);
    this.serverErrors.set({});

    this.repository.previewMunicipalityDistance(organizationId, scope).subscribe({
      next: (preview) => {
        this.busy.set(false);
        this.token = preview.token;
        this.reviewed = scope;
        this.preview.set(preview);
        this.announcement.set(`Vista previa lista: ${plural(preview.totals.affected, 'viaje se ve afectado', 'viajes se ven afectados')}. Confirma para aplicar.`);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.fail(toAppError(error), items.map((item) => item.municipalityCode));
      },
    });
  }

  /** Paso 2: aplica exactamente lo revisado con el token en memoria. */
  apply(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.token || !this.reviewed || !this.canApply()) return;

    this.busy.set(true);
    this.error.set(null);

    this.repository.applyMunicipalityDistance(organizationId, this.reviewed, this.token).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.discardReview();
        this.drafts.set(new Map());
        this.result.set(result);
        this.announcement.set(`Listo: ${plural(result.applied, 'viaje completado', 'viajes completados')}. ${plural(result.nowCalculated, 'ahora calculado', 'ahora calculados')} y ${plural(result.stillPending, 'sigue pendiente', 'siguen pendientes')}.`);
        // Recarga la página de grupos y, con ella, los conteos de pestañas y la franja de pendientes.
        this.load();
        this.operations.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);

        const failure = toAppError(error);

        this.error.set(failure);

        if (REVIEW_AGAIN_CODES.has(failure.code)) {
          this.discardReview();
          this.stale.set(true);
        }
      },
    });
  }

  /** La vista previa de una fila (lo que dice el servidor) para pintar su estado. */
  rowPreview(code: string): MunicipalityPreview['perMunicipality'][number] | null {
    return this.preview()?.perMunicipality.find((row) => row.municipalityCode === code) ?? null;
  }

  // ---------------------------------------------------------------- vehículos

  vehicleDraft(key: string): VehicleDraft {
    return this.vehicleDrafts()[key] ?? { fuel: '', configuration: '' };
  }

  setVehicleDraft(key: string, patch: Partial<VehicleDraft>): void {
    this.vehicleDrafts.update((current) => ({ ...current, [key]: { ...this.vehicleDraft(key), ...patch } }));
    this.vehicleErrors.update((current) => Object.fromEntries(Object.entries(current).filter(([k]) => k !== key)));
  }

  /** Guarda el combustible o la configuración elegidos. Un cambio estructural pide confirmación y se reenvía con `confirm_structural`. */
  async saveVehicle(group: CompletionGroup): Promise<void> {
    const organizationId = this.context.activeOrganizationId();
    const vehicleId = group.form.vehicleId;
    const draft = this.vehicleDraft(group.key);
    const fuelType = group.suggestedAction === 'SET_VEHICLE_FUEL' ? draft.fuel : '';
    const configurationCode = group.suggestedAction === 'SET_VEHICLE_CONFIGURATION' ? draft.configuration : '';

    if (!organizationId || !vehicleId || !this.canManageVehicles() || this.vehicleBusy() || (!fuelType && !configurationCode)) return;

    this.vehicleBusy.set(group.key);

    try {
      let outcome: VehicleCompletionResult;

      try {
        outcome = await this.send(organizationId, vehicleId, fuelType, configurationCode, false);
      } catch (error) {
        const failure = toAppError(error);

        if (failure.code !== 'VEHICLE_STRUCTURAL_CONFIRMATION_REQUIRED') throw failure;

        const accepted = await this.confirm.confirm({
          title: 'Cambiar la configuración del vehículo',
          message: `Cambiar la configuración de ${group.label} modifica la estructura del vehículo y se reevalúan sus viajes. ¿Quieres continuar?`,
          confirmLabel: 'Cambiar configuración',
        });

        if (!accepted) return;

        outcome = await this.send(organizationId, vehicleId, fuelType, configurationCode, true);
      }

      this.vehicleOutcomes.update((current) => ({ ...current, [group.key]: { message: outcomeText(outcome), canEstimate: outcome.estimation?.canEstimate === true } }));
      this.vehicleDrafts.update((current) => Object.fromEntries(Object.entries(current).filter(([k]) => k !== group.key)));
      this.announcement.set(`${group.label}: ${outcomeText(outcome)}`);
      this.load();
      this.operations.reload();
    } catch (error) {
      this.vehicleErrors.update((current) => ({ ...current, [group.key]: toAppError(error).message }));
    } finally {
      this.vehicleBusy.set(null);
    }
  }

  /** «Declarar rendimiento» / «Estimar»: abre el diálogo existente de rendimiento del vehículo (nada se estima solo). */
  openEfficiency(group: CompletionGroup): void {
    const organizationId = this.context.activeOrganizationId();
    const vehicleId = group.form.vehicleId;

    if (!organizationId || !vehicleId) return;

    this.efficiencyError.set(null);
    this.vehicles.get(organizationId, vehicleId).subscribe({
      next: (vehicle) => this.efficiencyVehicle.set(vehicle),
      error: (error: unknown) => this.efficiencyError.set(toAppError(error)),
    });
  }

  closeEfficiency(): void {
    this.efficiencyVehicle.set(null);
    this.load();
    this.operations.reload();
  }

  // ---------------------------------------------------------------- internos

  private send(organizationId: string, vehicleId: string, fuelType: string, configurationCode: string, confirmStructural: boolean): Promise<VehicleCompletionResult> {
    return new Promise((resolve, reject) =>
      this.repository.completeVehicle(organizationId, { vehicleId, fuelType: fuelType || null, configurationCode: configurationCode || null, confirmStructural }).subscribe({ next: resolve, error: reject }),
    );
  }

  /** 422 por fila (`municipalities.N.distance_km`) se dice en esa fila; el resto, en el mensaje del módulo. */
  private fail(failure: AppError, codes: readonly string[]): void {
    const byRow: Record<string, string> = {};

    for (const detail of failure.details) {
      const index = /^municipalities\.(\d+)\./.exec(detail.field)?.[1];
      const code = index === undefined ? undefined : codes[Number(index)];

      if (code && detail.message && failure.code === 'INVALID_FIELD_VALUE') byRow[code] = detail.message;
    }

    if (Object.keys(byRow).length > 0) {
      this.serverErrors.set(byRow);
      this.announcement.set('Hay kilómetros que corregir. Revisa las filas marcadas.');

      return;
    }

    this.error.set(failure);
  }

  private discardReview(): void {
    this.token = null;
    this.reviewed = null;
    this.preview.set(null);
    this.stale.set(false);
  }

  private resetResults(): void {
    this.discardReview();
    this.result.set(null);
    this.error.set(null);
    this.serverErrors.set({});
  }

  private clear(): void {
    this.kind.set(null);
    this.page.set(1);
    this.drafts.set(new Map());
    this.vehicleDrafts.set({});
    this.vehicleOutcomes.set({});
    this.vehicleErrors.set({});
    this.vehicleBusy.set(null);
    this.efficiencyVehicle.set(null);
    this.efficiencyError.set(null);
    this.busy.set(false);
    this.announcement.set('');
    this.maxLimit.set(null);
    this.resetResults();
  }
}

/** «Guardado. Se reevaluaron 40 viajes; 5 siguen pendientes.» (cifras del servidor). */
function outcomeText(outcome: VehicleCompletionResult): string {
  if (!outcome.changed) return 'Sin cambios: el vehículo ya tenía ese dato.';

  return `Guardado. ${plural(outcome.reevaluated, 'viaje reevaluado', 'viajes reevaluados')}; ${plural(outcome.stillPending, 'sigue pendiente', 'siguen pendientes')}.`;
}
