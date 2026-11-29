import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config';
import { AppError } from '../../../core/errors/app-error';
import { toAppError } from '../../../core/errors/http-error-mapper';
import { ConfirmService } from '../../../core/notifications/confirm.service';
import { ToastService } from '../../../core/notifications/toast.service';
import { ContextResetRegistry } from '../../../core/org/context-reset';
import { ScopedResource } from '../../../core/org/scoped-resource';
import {
  BiCatalog,
  BiConnectionList,
  BiCreatedToken,
  BiDashboardAdmin,
  BiDashboardDraft,
  BiToken,
  BiTokenDraft,
} from '../../../domain/models/analytics-bi';
import { PlatformBiRepository } from '../../../domain/repositories/analytics-bi.repositories';
import { feedBaseUrl, feedState, lastPulled } from '../../analytics-bi/analytics-bi.view';
import { buildPowerQueryScript } from './power-query-script';

/**
 * Estado de «Analítica BI» en la consola de la plataforma (solo super administradores; la ruta lo exige y el servidor lo vuelve a exigir con `bi:manage` GLOBAL).
 * Dos áreas: los TABLEROS (registrar, editar, activar, ordenar, eliminar y asignar a empresas) y la CONEXIÓN DE DATOS por empresa (claves, conjuntos, script de Power Query M).
 * El secreto de una clave nueva vive SOLO en `revealed` (memoria): no se guarda en ningún almacenamiento, no se muestra otra vez y se descarta al cerrar el aviso, al salir de la pantalla y al cerrar sesión.
 */
@Injectable({ providedIn: 'root' })
export class PlatformBiFacade {
  private readonly repository = inject(PlatformBiRepository);
  private readonly toast = inject(ToastService);
  private readonly confirmService = inject(ConfirmService);
  private readonly registry = inject(ContextResetRegistry);
  private readonly config = inject(APP_CONFIG);
  private readonly document = inject(DOCUMENT);

  // Tableros
  readonly dashboards = this.registry.track(new ScopedResource<readonly BiDashboardAdmin[]>());
  readonly saving = signal(false);
  readonly saveError = signal<AppError | null>(null);

  // Conexión de datos
  readonly organizations = this.registry.track(new ScopedResource<BiConnectionList>());
  readonly query = signal('');
  /** Buscador de empresas del diálogo de asignación (independiente de la lista de conexiones). */
  readonly picker = this.registry.track(new ScopedResource<BiConnectionList>());
  readonly selectedOrganization = signal<string | null>(null);
  readonly catalog = this.registry.track(new ScopedResource<BiCatalog>());
  readonly tokens = this.registry.track(new ScopedResource<readonly BiToken[]>());
  readonly revealed = signal<BiCreatedToken | null>(null);
  readonly creating = signal(false);
  readonly createError = signal<AppError | null>(null);
  readonly revoking = signal<string | null>(null);

  /** La consola es solo de super administradores (ruta y servidor lo exigen): quien llega aquí siempre puede crear y revocar claves. */
  readonly canManage = signal(true).asReadonly();

  readonly feedUrl = computed(() => {
    const catalog = this.catalog.data();

    return catalog ? feedBaseUrl(catalog.feed, this.config.apiBaseUrl, this.document.location?.origin ?? '') : null;
  });
  readonly feedState = computed(() => feedState(this.tokens.data() ?? []));
  readonly lastPulled = computed(() => lastPulled(this.tokens.data() ?? []));
  readonly selectedOrganizationName = computed(() => this.organizations.data()?.items.find((item) => item.id === this.selectedOrganization())?.name ?? null);

  private epoch = 0;

  constructor() {
    this.registry.track({ reset: () => this.resetState() });
  }

  // ── Tableros ──

  loadDashboards(): void {
    this.dashboards.load(this.repository.dashboards(), { keepData: true });
  }

  saveDashboard(id: string | null, draft: BiDashboardDraft, done?: (saved: BiDashboardAdmin) => void): void {
    if (this.saving()) return;

    this.saving.set(true);
    this.saveError.set(null);

    const request = id === null ? this.repository.createDashboard(draft) : this.repository.updateDashboard(id, draft);

    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.replaceDashboard(saved);
        this.toast.success(id === null ? `Tablero «${saved.name}» registrado. Aún no lo ve ninguna empresa: asígnalo.` : `Tablero «${saved.name}» actualizado.`);
        done?.(saved);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.saveError.set(toAppError(error));
      },
    });
  }

  setActive(dashboard: BiDashboardAdmin, isActive: boolean): void {
    this.repository.updateDashboard(dashboard.id, { isActive }).subscribe({
      next: (saved) => {
        this.replaceDashboard(saved);
        this.toast.success(isActive ? `«${saved.name}» activado: lo ven las empresas asignadas.` : `«${saved.name}» desactivado: ninguna empresa lo ve.`);
      },
      error: (error: unknown) => this.toast.error(toAppError(error)),
    });
  }

  async remove(dashboard: BiDashboardAdmin): Promise<void> {
    const count = dashboard.organizations.length;
    const accepted = await this.confirmService.confirm({
      title: `Eliminar «${dashboard.name}»`,
      message: count === 0 ? 'El tablero se elimina del registro. Ninguna empresa lo tenía asignado.' : `El tablero desaparece de ${count === 1 ? '1 empresa' : `${count} empresas`}: sus personas dejan de verlo. No se puede deshacer.`,
      confirmLabel: 'Eliminar tablero',
      danger: true,
    });

    if (!accepted) return;

    this.repository.deleteDashboard(dashboard.id).subscribe({
      next: () => {
        this.dashboards.replace((this.dashboards.data() ?? []).filter((item) => item.id !== dashboard.id));
        this.toast.success(`Tablero «${dashboard.name}» eliminado.`);
      },
      error: (error: unknown) => this.toast.error(toAppError(error)),
    });
  }

  assign(dashboard: BiDashboardAdmin, organizationIds: readonly string[], done?: () => void): void {
    if (this.saving()) return;

    this.saving.set(true);
    this.saveError.set(null);
    this.repository.assign(dashboard.id, organizationIds).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.replaceDashboard(saved);
        this.toast.success(`«${saved.name}»: ${saved.organizations.length === 1 ? '1 empresa lo ve' : `${saved.organizations.length} empresas lo ven`}.`);
        done?.();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.saveError.set(toAppError(error));
      },
    });
  }

  /** Sube (`-1`) o baja (`+1`) un tablero en el orden en que lo ven las empresas. */
  move(dashboard: BiDashboardAdmin, delta: -1 | 1): void {
    const list = [...(this.dashboards.data() ?? [])];
    const from = list.findIndex((item) => item.id === dashboard.id);
    const to = from + delta;

    if (from < 0 || to < 0 || to >= list.length) return;

    [list[from], list[to]] = [list[to], list[from]];
    this.repository.reorder(list.map((item) => item.id)).subscribe({
      next: (ordered) => this.dashboards.replace(ordered),
      error: (error: unknown) => this.toast.error(toAppError(error)),
    });
  }

  clearSaveError(): void {
    this.saveError.set(null);
  }

  private replaceDashboard(saved: BiDashboardAdmin): void {
    const list = this.dashboards.data() ?? [];

    this.dashboards.replace(list.some((item) => item.id === saved.id) ? list.map((item) => (item.id === saved.id ? saved : item)) : [...list, saved]);
  }

  // ── Conexión de datos ──

  loadOrganizations(query = this.query()): void {
    this.query.set(query);
    this.organizations.load(this.repository.organizations(query), { keepData: true });
  }

  searchPicker(query: string): void {
    this.picker.load(this.repository.organizations(query), { keepData: true });
  }

  selectOrganization(organizationId: string | null): void {
    this.selectedOrganization.set(organizationId);
    this.dismissSecret();
    this.catalog.reset();
    this.tokens.reset();

    if (organizationId) this.loadConnection();
  }

  loadConnection(): void {
    const organizationId = this.selectedOrganization();

    if (!organizationId) return;

    this.catalog.load(this.repository.catalog(organizationId), { keepData: true });
    this.tokens.load(this.repository.tokens(organizationId), { keepData: true });
  }

  /** Script de Power Query M del conjunto (sin secreto: lleva el marcador del token); `null` si falta el catálogo o el conjunto. */
  scriptFor(datasetKey: string): string | null {
    const catalog = this.catalog.data();
    const feedUrl = this.feedUrl();
    const dataset = catalog?.datasets.find((item) => item.key === datasetKey);

    return catalog && feedUrl && dataset ? buildPowerQueryScript({ feedUrl, datasetKey: dataset.key, columns: dataset.columns, pageSize: catalog.feed.defaultPageSize }) : null;
  }

  create(draft: BiTokenDraft): void {
    const organizationId = this.selectedOrganization();

    if (!organizationId || this.creating()) return;

    const epoch = this.epoch;

    this.creating.set(true);
    this.createError.set(null);
    this.repository.createToken(organizationId, draft).subscribe({
      next: (created) => {
        if (epoch !== this.epoch) return;

        this.creating.set(false);
        this.revealed.set(created);
        this.tokens.replace([created.token, ...(this.tokens.data() ?? [])]);
        this.toast.success('Clave creada. Cópiala ahora: no se volverá a mostrar.');
        this.loadOrganizations();
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        this.creating.set(false);
        this.createError.set(toAppError(error));
      },
    });
  }

  revoke(token: BiToken): void {
    const organizationId = this.selectedOrganization();

    if (!organizationId || this.revoking()) return;

    const epoch = this.epoch;

    this.revoking.set(token.id);
    this.repository.revokeToken(organizationId, token.id).subscribe({
      next: (revoked) => {
        if (epoch !== this.epoch) return;

        this.revoking.set(null);
        this.tokens.replace((this.tokens.data() ?? []).map((item) => (item.id === revoked.id ? revoked : item)));
        this.toast.success(`Clave «${revoked.name}» revocada. Power BI ya no podrá usarla.`);
        this.loadOrganizations();
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        this.revoking.set(null);
        this.toast.error(toAppError(error));
      },
    });
  }

  /** Descarta el secreto mostrado (la persona ya lo copió o cerró el aviso). */
  dismissSecret(): void {
    this.revealed.set(null);
  }

  /** Al salir de la pantalla: el secreto no sobrevive a la navegación. */
  stop(): void {
    this.dismissSecret();
    this.createError.set(null);
    this.saveError.set(null);
  }

  private resetState(): void {
    this.epoch++;
    this.revealed.set(null);
    this.creating.set(false);
    this.createError.set(null);
    this.revoking.set(null);
    this.saving.set(false);
    this.saveError.set(null);
    this.query.set('');
    this.selectedOrganization.set(null);
  }
}
