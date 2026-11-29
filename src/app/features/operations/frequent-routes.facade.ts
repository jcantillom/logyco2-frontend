import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { FrequentRoute, FrequentRoutesPage, RouteSuggestion } from '../../domain/models/frequent-routes';
import { DeclaredDistanceSource } from '../../domain/models/manual-trips';
import { FrequentRoutesRepository } from '../../domain/repositories/frequent-routes.repositories';
import { parseDecimal } from './trip-batch.paste';

/** Cuántas rutas se ofrecen como atajos en el formulario: favoritas primero, luego las más usadas. */
export const CHIP_LIMIT = 4;
/** El servidor admite hasta 200 rutas por empresa: «Gestionar rutas» las pide todas y las pagina aquí. */
export const MANAGE_LIMIT = 200;
const QUERY_DEBOUNCE_MS = 250;
const MIN_PAGE_ROWS = 3;
const MAX_PAGE_ROWS = 8;
/** Alto que ocupan el diálogo sin filas (título, pestañas, búsqueda, paginador y pie) y cada fila, para repartir las filas según la pantalla. */
const DIALOG_CHROME_PX = 330;
const ROW_PX = 46;

export type RoutesTab = 'mine' | 'suggested';

/** Edición en línea de una ruta: los km vacíos significan «sin km declarados»; nunca se proponen. */
export interface RouteEdit {
  readonly id: string;
  readonly name: string;
  readonly km: string;
  readonly source: DeclaredDistanceSource;
}

/**
 * «Rutas frecuentes»: los atajos del formulario y el panel «Gestionar rutas» (buscar, favorita, editar, borrar con confirmación y sugeridas).
 * La plataforma nunca pone km por su cuenta: solo existen los que la empresa declaró.
 */
@Injectable({ providedIn: 'root' })
export class FrequentRoutesFacade {
  private readonly repository = inject(FrequentRoutesRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly registry = inject(ContextResetRegistry);
  private readonly destroyRef = inject(DestroyRef);

  readonly chips = this.registry.track(new ScopedResource<FrequentRoutesPage>());
  readonly all = this.registry.track(new ScopedResource<FrequentRoutesPage>());
  readonly suggestions = this.registry.track(new ScopedResource<RouteSuggestion[]>());

  readonly isOpen = signal(false);
  readonly tab = signal<RoutesTab>('mine');
  readonly query = signal('');
  readonly page = signal(0);
  readonly pageSize = signal(MAX_PAGE_ROWS);
  readonly editing = signal<RouteEdit | null>(null);
  readonly confirmingId = signal<string | null>(null);
  /** Identificador de lo que se está guardando (una ruta o una sugerencia). */
  readonly busyKey = signal<string | null>(null);
  readonly error = signal<AppError | null>(null);
  readonly announcement = signal('');

  readonly canManage = computed(() => this.access.can('imports:create'));
  readonly routes = computed(() => this.all.data()?.items ?? []);
  readonly total = computed(() => this.all.data()?.total ?? 0);
  readonly maxRoutes = computed(() => this.all.data()?.maxRoutes ?? this.chips.data()?.maxRoutes ?? 0);
  readonly limitReached = computed(() => this.maxRoutes() > 0 && this.total() >= this.maxRoutes());
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.routes().length / this.pageSize())));
  readonly pageRoutes = computed(() => {
    const start = Math.min(this.page(), this.pageCount() - 1) * this.pageSize();

    return this.routes().slice(start, start + this.pageSize());
  });
  /** La empresa aún no tiene rutas (sin búsqueda activa): se explica para qué sirven. */
  readonly empty = computed(() => this.all.status() === 'ready' && this.routes().length === 0 && this.query().trim() === '');

  private readonly queries = new Subject<string>();

  constructor() {
    this.registry.track({ reset: () => this.reset() });
    this.queries.pipe(debounceTime(QUERY_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadAll());
  }

  /** Los atajos del formulario de un viaje. */
  loadChips(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.canManage()) return;

    this.chips.load(this.repository.list(organizationId, { limit: CHIP_LIMIT }), { keepData: true });
  }

  /** Abre «Gestionar rutas» con las filas que caben en la altura de la ventana (sin scroll interno). */
  open(viewportHeight: number): void {
    this.pageSize.set(Math.max(MIN_PAGE_ROWS, Math.min(MAX_PAGE_ROWS, Math.floor((viewportHeight - DIALOG_CHROME_PX) / ROW_PX))));
    this.isOpen.set(true);
    this.tab.set('mine');
    this.query.set('');
    this.page.set(0);
    this.error.set(null);
    this.editing.set(null);
    this.confirmingId.set(null);
    this.loadAll();
  }

  close(): void {
    this.isOpen.set(false);
    this.editing.set(null);
    this.confirmingId.set(null);
    this.loadChips();
  }

  setTab(tab: RoutesTab): void {
    this.tab.set(tab);
    this.error.set(null);

    if (tab === 'suggested') this.loadSuggestions();
  }

  setQuery(text: string): void {
    this.query.set(text);
    this.page.set(0);
    this.queries.next(text.trim());
  }

  goToPage(page: number): void {
    this.page.set(Math.max(0, Math.min(page, this.pageCount() - 1)));
  }

  toggleFavourite(route: FrequentRoute): void {
    this.mutate(route.id, this.repository.update(this.organizationId(), route.id, { favourite: !route.favourite }), route.favourite ? 'Se quitó de favoritas.' : 'Se marcó como favorita.');
  }

  startEdit(route: FrequentRoute): void {
    this.error.set(null);
    this.confirmingId.set(null);
    this.editing.set({ id: route.id, name: route.name, km: route.declaredKm === null ? '' : String(route.declaredKm), source: route.distanceSource ?? 'USER' });
  }

  changeEdit(change: Partial<Omit<RouteEdit, 'id'>>): void {
    this.editing.update((edit) => (edit ? { ...edit, ...change } : edit));
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.error.set(null);
  }

  /** Guarda lo editado; km vacíos borran los declarados. */
  saveEdit(): void {
    const edit = this.editing();

    if (!edit) return;

    const km = parseDecimal(edit.km);
    const name = edit.name.trim();

    if (km === null || (km !== '' && Number(km) <= 0)) {
      this.error.set(new AppError('validation', 'INVALID_FIELD_VALUE', 422, 'Escribe los km con números, mayores que cero, o déjalos en blanco.'));

      return;
    }

    this.mutate(edit.id, this.repository.update(this.organizationId(), edit.id, { ...(name ? { name } : {}), declaredKm: km === '' ? null : km, ...(km ? { distanceSource: edit.source } : {}) }), 'Ruta guardada.', () => this.editing.set(null));
  }

  askRemove(id: string): void {
    this.editing.set(null);
    this.error.set(null);
    this.confirmingId.set(id);
  }

  cancelRemove(): void {
    this.confirmingId.set(null);
  }

  confirmRemove(id: string): void {
    this.mutate(id, this.repository.remove(this.organizationId(), id), 'Ruta eliminada.', () => this.confirmingId.set(null));
  }

  /** «Guardar como ruta»: una sugerencia pasa a ser ruta, sin km. */
  saveSuggestion(suggestion: RouteSuggestion): void {
    this.mutate(suggestionKey(suggestion), this.repository.create(this.organizationId(), { origin: suggestion.origin.code, destination: suggestion.destination.code }), 'Ruta guardada.', () => this.loadSuggestions());
  }

  // ------------------------------------------------------------------ privado

  private loadAll(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return;

    const text = this.query().trim();

    this.all.load(this.repository.list(organizationId, { ...(text ? { query: text } : {}), limit: MANAGE_LIMIT }), { keepData: true });
  }

  private loadSuggestions(): void {
    const organizationId = this.context.activeOrganizationId();

    if (organizationId) this.suggestions.load(this.repository.suggestions(organizationId), { keepData: true });
  }

  private mutate(key: string, request: Observable<unknown>, done: string, after?: () => void): void {
    this.busyKey.set(key);
    this.error.set(null);
    request.subscribe({
      next: () => {
        this.busyKey.set(null);
        after?.();
        this.announcement.set(done);
        this.loadAll();
        this.loadChips();
      },
      error: (error: unknown) => {
        this.busyKey.set(null);
        this.error.set(toAppError(error));
      },
    });
  }

  private organizationId(): string {
    const id = this.context.activeOrganizationId();

    if (!id) throw new Error('No hay una empresa activa.');

    return id;
  }

  private reset(): void {
    this.isOpen.set(false);
    this.query.set('');
    this.page.set(0);
    this.editing.set(null);
    this.confirmingId.set(null);
    this.busyKey.set(null);
    this.error.set(null);
    this.announcement.set('');
  }
}

/** Identifica una sugerencia (no tiene id): el par origen-destino. */
export const suggestionKey = (suggestion: RouteSuggestion): string => `${suggestion.origin.code}>${suggestion.destination.code}`;
