import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { Vehicle, VehicleFilter, VehicleOwnership, VehicleStatus, VehicleSummary } from '../../domain/models/vehicles';
import { SCOPE_COLORS, SCOPE_SHORT_LABELS } from '../../shared/ui/scope/scope.view';
import { watchFit } from '../../shared/ui/fit-height';
import { formatCount } from '../../shared/ui/number-format';
import { PaginationComponent } from '../../shared/ui/pagination.component';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { StatusBadgeComponent } from '../../shared/ui/status-badge.component';
import { KPI_TILE_STYLES } from '../../shared/ui/kpi-tile.styles';
import { TRUCK_ICON } from '../../shared/ui/icons';
import { VehicleInventory } from './vehicle-inventory';
import { ORIGIN_LABELS, efficiencyListText, efficiencyText } from './vehicle-efficiency.view';
import { DEFAULT_ROWS, rowsFor } from './vehicle-inventory.fit';
import { UNRECOGNIZED_CONFIGURATION, UNRECOGNIZED_CONFIGURATION_HINT, isUnrecognizedConfiguration, vehicleTypeLabel } from './vehicles.display';
import { FUEL_OPTIONS, OWNERSHIP_LABELS, SOURCE_LABELS, STATUS_LABELS, fuelLabel } from './vehicles.labels';
import { SEARCH_DEBOUNCE_MS } from '../../shared/ui/timing';

/** Trazos de los íconos (viewBox 24, sin relleno). */
const ICONS = {
  truck: TRUCK_ICON,
  off: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12h8',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  filter: 'M3 5h18l-7 8v6l-4-2v-4z',
  plus: 'M12 5v14M5 12h14',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 .01 0',
  gauge: 'M4 18a9 9 0 1 1 16 0M12 18l4-6M7 18h.01M17 18h.01M12 9v.01',
  sheet: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
} as const;

interface Tile {
  readonly id: 'registered' | 'inactive';
  readonly label: string;
  readonly value: number;
  readonly icon: string;
  readonly tone: string;
  readonly action: () => void;
}

/**
 * Inventario de vehículos de una empresa: tarjetas de resumen, búsqueda, filtros, tabla y paginación. Lee de un `VehicleInventory`
 * (la empresa activa o, en la consola de plataforma, una empresa elegida) y no sabe quién lo usa: con `readOnly` las tarjetas dejan de
 * ser botones y no hay acciones de registro ni de carga.
 */
@Component({
  selector: 'app-vehicle-inventory',
  imports: [DatePipe, NgTemplateOutlet, ReactiveFormsModule, PaginationComponent, ResourceStateComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    KPI_TILE_STYLES,
    `
      :host { display: block; container-type: inline-size; }
      svg.i { width: 1em; height: 1em; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; flex: none; }
      .kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 280px)); gap: 12px; }
      .kpis .skeleton { height: 60px; border-radius: 14px; }
      .kpis { --kpi-chip: 40px; --kpi-glyph: 22px; }
      .panel { border: 1px solid var(--c-bd); border-radius: 16px; background: var(--c-sf); padding: 14px 20px 16px; box-shadow: var(--shadow); }
      .anchor { height: 0; }
      .tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
      .tools .grow { flex: 1 1 220px; }
      .search { position: relative; display: block; max-width: 340px; }
      .search svg { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); font-size: 18px; color: var(--c-mu); pointer-events: none; }
      .search .input { padding-left: 40px; min-height: 38px; width: 100%; border-radius: 12px; }
      .btn-f { display: inline-flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--c-bd); background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.88rem; font-weight: 600; cursor: pointer; }
      .btn-f:hover, .btn-f[aria-expanded='true'] { border-color: var(--c-primary); background: var(--c-ok-soft); }
      .btn-f:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .btn-f i { font-style: normal; background: var(--c-primary); color: var(--c-sf); border-radius: 999px; padding: 0 7px; font-size: 0.75rem; font-weight: 800; }
      .add { display: inline-flex; align-items: center; gap: 8px; min-height: 38px; }
      .filters { display: flex; gap: 12px; flex-wrap: wrap; margin: 0 0 14px; }
      .filters select.input { min-height: 40px; width: auto; border-radius: 10px; }
      .tw { border: 1px solid var(--c-bd); border-radius: 14px; overflow: hidden; }
      .tbl { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: 0.87rem; }
      .tbl .c-plate { width: 12%; } .tbl .c-cfg { width: 12%; } .tbl .c-type { width: 16%; } .tbl .c-fuel { width: 9%; } .tbl .c-own { width: 13%; } .tbl .c-eff { width: 14%; } .tbl .c-year { width: 6%; } .tbl .c-state { width: 7%; } .tbl .c-date { width: 8%; } .tbl .c-act { width: 84px; }
      .tbl th { text-align: left; height: 41px; padding: 0 14px; font-weight: 600; font-size: 0.82rem; color: var(--c-text2); background: var(--c-s2); white-space: nowrap; border-bottom: 1px solid var(--c-bd); }
      .tbl td { height: 54px; box-sizing: border-box; padding: 4px 14px; border-bottom: 1px solid var(--c-bd); vertical-align: middle; overflow: hidden; }
      .tbl tbody tr { height: 54px; }
      .tx { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tx2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; line-height: 1.3; }
      .tbl thead th:not(:first-child), .tbl td { text-align: center; }
      .tbl tbody tr:last-child td { border-bottom: 0; }
      .tbl tbody tr:hover td { background: color-mix(in srgb, var(--c-s2) 60%, transparent); }
      .tbl tbody th { height: 54px; box-sizing: border-box; padding: 4px 14px; overflow: hidden; border-bottom: 1px solid var(--c-bd); background: none; font-size: inherit; font-weight: 700; letter-spacing: 0.03em; color: var(--c-head); text-align: left; }
      .tbl tbody tr:last-child th { border-bottom: 0; }
      .tbl small { display: block; color: var(--c-mu); font-size: 0.76rem; }
      .tbl .nw { white-space: nowrap; }
      .tbl .scope { display: inline-flex; align-items: center; justify-content: center; gap: 5px; }
      .tbl .scope i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--sc); }
      .tbl .eff { display: inline-flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 2px 8px; }
      .tbl .acts { display: inline-flex; gap: 6px; }
      .ibtn { display: inline-grid; place-items: center; width: 34px; height: 34px; padding: 0; border-radius: 10px; cursor: pointer; background: var(--c-sf); border: 1px solid color-mix(in srgb, var(--c-primary) 40%, var(--c-sf)); color: var(--c-head); }
      .ibtn:hover { background: var(--c-ok-soft); }
      .ibtn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .ibtn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
      .empty { text-align: center; padding: 34px 16px; }
      .empty h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      .empty p { margin: 6px auto 14px; max-width: 460px; color: var(--c-mu); }
      .empty .row { justify-content: center; }
      .empty-ico { display: inline-grid; place-items: center; width: 52px; height: 52px; margin-bottom: 12px; border-radius: 50%; background: var(--c-ok-soft); color: var(--c-primary); font-size: 24px; }
      .foot { margin-top: 12px; min-height: 36px; }
            @container (max-width: 720px) {
        .kpis { grid-template-columns: 1fr; }
        .panel { padding: 14px; }
        .tbl { table-layout: auto; }
        .tbl td, .tbl tbody th { height: auto; overflow: visible; }
        .tbl tbody tr { height: auto; }
        .tw { border: 0; border-radius: 0; overflow: visible; }
        .tbl thead { display: none; }
        .tbl, .tbl tbody { display: block; }
        .tbl tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; padding: 12px 14px; margin-bottom: 10px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
        .tbl td, .tbl tbody th { display: block; padding: 0; border: 0; background: none !important; }
        .tbl td { text-align: left; }
        .tbl td[data-l]::before { content: attr(data-l) ': '; color: var(--c-mu); }
        .tbl .k-plate, .tbl .k-act { grid-row: 1; }
        .tbl .k-plate { grid-column: 1; }
        .tbl .k-act { grid-column: 2; text-align: right; }
        .tbl td:not(.k-act) { grid-column: 1 / -1; }
      }
    `,
  ],
  template: `
      <section class="kpis" aria-label="Resumen de vehículos" data-testid="vehicle-tiles" [attr.aria-busy]="source().summary.status() === 'loading'">
        @if (source().summary.data(); as s) {
          @for (t of tiles(s); track t.id) {
            @if (readOnly()) {
              <div class="kpi sm" [class]="t.tone" [attr.data-testid]="'tile-' + t.id"><ng-container *ngTemplateOutlet="body; context: { $implicit: t }" /></div>
            } @else {
              <button type="button" class="kpi sm" [class]="t.tone" [attr.data-testid]="'tile-' + t.id" (click)="t.action()"><ng-container *ngTemplateOutlet="body; context: { $implicit: t }" /></button>
            }
          }
        } @else if (source().summary.status() === 'error') {
          <div class="alert alert-danger" role="alert" style="grid-column: 1 / -1">
            <div class="stack" style="gap: 4px; flex: 1"><strong>{{ source().summary.error()?.message }}</strong></div>
            <button type="button" class="btn btn-secondary btn-sm" (click)="source().loadSummary()">Reintentar</button>
          </div>
        } @else {
          <span class="sr-only" role="status">Cargando resumen…</span>
          @for (n of [1, 2]; track n) { <span class="skeleton"></span> }
        }
      </section>
      <ng-template #body let-t><span class="label">{{ t.label }}</span><b class="value">{{ count(t.value) }}</b><span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="t.icon" /></svg></span></ng-template>

      <section class="panel" aria-labelledby="vehicles-heading">
        <h2 id="vehicles-heading" class="sr-only">Lista de vehículos</h2>
        <div class="tools">
          <label class="search grow">
            <span class="sr-only">Buscar por placa</span>
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.search" /></svg>
            <input class="input" type="search" placeholder="Buscar por placa" autocomplete="off" [formControl]="search" />
          </label>
          <button type="button" class="btn-f" data-testid="more-filters" aria-controls="vehicle-filters" [attr.aria-expanded]="filtersOpen()" (click)="filtersOpen.set(!filtersOpen())">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.filter" /></svg>Más filtros@if (activeFilters() > 0) { <i>{{ activeFilters() }}</i> }
          </button>
          @if (canManage()) {
            @if (canEstimate()) {
              <button type="button" class="btn-f" data-testid="open-estimation" [disabled]="estimateOff()" [attr.title]="estimateOff() ? offNote : null" [attr.aria-label]="estimateOff() ? 'Estimar rendimiento de pendientes. ' + offNote : null" (click)="estimate.emit($event)">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.gauge" /></svg>Estimar rendimiento de pendientes
              </button>
            }
            <button type="button" class="btn-f" data-testid="open-ficha" (click)="ficha.emit($event)">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.sheet" /></svg>Ficha de rendimiento
            </button>
            <button type="button" class="btn btn-primary add" data-testid="register-vehicle" (click)="register.emit($event)">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.plus" /></svg>Registrar vehículo
            </button>
          }
        </div>

        @if (filtersOpen()) {
          <div class="filters" id="vehicle-filters" data-testid="vehicle-filters">
            <select class="input" aria-label="Filtrar por estado" [value]="source().filter().status ?? ''" (change)="applyStatus($any($event.target).value || undefined)">
              <option value="">Todos los estados</option>
              <option value="ACTIVE">Activo</option>
              <option value="INACTIVE">Inactivo</option>
            </select>
            <select class="input" aria-label="Filtrar por combustible" [value]="source().filter().fuel ?? ''" (change)="applyFilter({ fuel: $any($event.target).value || undefined })">
              <option value="">Todos los combustibles</option>
              @for (fuel of fuelOptions; track fuel.value) { <option [value]="fuel.value" [selected]="fuel.value === source().filter().fuel">{{ fuel.label }}</option> }
            </select>
            <select class="input" aria-label="Filtrar por configuración" [value]="source().filter().configuration ?? ''" (change)="applyFilter({ configuration: $any($event.target).value || undefined })">
              <option value="">Todas las configuraciones</option>
              @for (item of source().catalog.data()?.items ?? []; track item.code) { <option [value]="item.code" [selected]="item.code === source().filter().configuration">{{ item.code }}</option> }
            </select>
            @if (!readOnly()) {
              <select class="input" aria-label="Filtrar por propiedad" data-testid="filter-ownership" [value]="source().filter().ownership ?? ''" (change)="applyFilter({ ownership: $any($event.target).value || undefined })">
                <option value="">Todas las propiedades</option>
                @for (o of ownershipOptions; track o.value) { <option [value]="o.value" [selected]="o.value === source().filter().ownership">{{ o.label }}</option> }
              </select>
            }
          </div>
        }

        <div #rowsAnchor class="anchor" aria-hidden="true"></div>
        <app-resource-state [status]="source().list.status()" [error]="source().list.error()" (retry)="source().loadList()">
          <p class="sr-only" aria-live="polite" data-testid="results-live">{{ count(source().list.data()?.total ?? 0) }} {{ source().list.data()?.total === 1 ? 'vehículo' : 'vehículos' }}</p>
          @if (source().list.data(); as page) {
            @if (page.total === 0) {
              <div class="empty" data-testid="vehicles-empty">
                <span class="empty-ico" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><path [attr.d]="icons.truck" /></svg></span>
                @if (hasFilter()) {
                  <h2>Sin resultados</h2>
                  <p>Ningún vehículo coincide con la búsqueda o los filtros.</p>
                  <button type="button" class="btn btn-secondary" data-testid="clear-filters" (click)="clearFilters()">Quitar filtros</button>
                } @else {
                  @if (readOnly()) {
                    <h2>Esta empresa aún no tiene vehículos registrados.</h2>
                  } @else {
                    <h2>Aún no tienes vehículos registrados.</h2>
                    @if (canManage()) {
                      <p>Registra el primero con «Registrar vehículo».</p>
                      <div class="row"><button type="button" class="btn btn-secondary" data-testid="register-empty" (click)="register.emit($event)">Registrar vehículo</button></div>
                    }
                  }
                }
              </div>
            } @else {
              <div class="tw">
                <table class="tbl" data-testid="vehicle-table">
                  <caption class="sr-only">Vehículos de la empresa</caption>
                  <thead>
                    <tr>
                      <th scope="col" class="c-plate">Placa</th><th scope="col" class="c-cfg">Configuración</th><th scope="col" class="c-type">Tipo</th><th scope="col" class="c-fuel">Combustible</th><th scope="col" class="c-own">Propiedad</th>@if (!readOnly()) { <th scope="col" class="c-eff">Rendimiento</th> }<th scope="col" class="c-year">Modelo</th>
                      <th scope="col" class="c-state">Estado</th><th scope="col" class="c-date">Fecha de registro</th><th scope="col" class="c-act"><span class="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (v of page.items; track v.id) {
                      <tr>
                        <th scope="row" class="k-plate"><span class="tx">{{ v.plate }}</span>@if (v.plateOriginal !== v.plate || v.source === 'IMPORT') { <small class="tx" [attr.title]="plateNote(v)">@if (v.plateOriginal !== v.plate) { Como llegó: {{ v.plateOriginal }} }@if (v.plateOriginal !== v.plate && v.source === 'IMPORT') { · }@if (v.source === 'IMPORT') { <span data-testid="source-import">Origen: {{ sourceLabels.IMPORT }}</span> }</small> }</th>
                        <td data-l="Configuración"><span class="tx">{{ v.configurationCode ?? '—' }}</span>@if (unrecognized(v)) { <small class="tx warn" data-testid="config-unrecognized" [attr.title]="unrecognizedHint">{{ unrecognizedText }}</small> }</td>
                        <td data-l="Tipo"><span class="tx2" [attr.title]="typeText(v)">{{ typeText(v) }}</span></td>
                        <td data-l="Combustible"><span class="tx">{{ fuelText(v.fuelType) }}</span></td>
                        <td data-l="Propiedad" data-testid="ownership-cell"><span class="tx">{{ ownershipLabels[v.ownership] }}</span><small class="tx scope" [style.--sc]="scopeColor[v.ghgScope]" [attr.title]="scopeTitle(v)" data-testid="scope-chip"><i aria-hidden="true"></i>{{ scopeLabels[v.ghgScope] }}</small></td>
                        @if (!readOnly()) {
                          <td data-l="Rendimiento" data-testid="efficiency-cell">
                            @if (v.efficiency; as e) {
                              <span class="eff"><span class="nw" [attr.title]="fullText(e.value, e.unit)">{{ valueText(e.value, e.unit) }}</span><app-status-badge [label]="originLabels[e.origin]" /></span>
                            } @else {
                              <span class="muted nw" data-testid="efficiency-none">Sin rendimiento</span>
                            }
                          </td>
                        }
                        <td data-l="Modelo">{{ v.modelYear ?? '—' }}</td>
                        <td data-l="Estado"><app-status-badge [label]="statusLabels[v.status]" /></td>
                        <td class="nw" data-l="Registro">{{ v.createdAt | date: 'd MMM y' }}</td>
                        <td class="k-act"><span class="acts">@if (!readOnly()) { <button type="button" class="ibtn" data-testid="open-efficiency" title="Rendimiento" [attr.aria-label]="'Rendimiento de ' + v.plate" (click)="efficiency.emit({ vehicle: v, event: $event })"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.gauge" /></svg></button> }<button type="button" class="ibtn" data-testid="view-detail" title="Ver detalle" [attr.aria-label]="'Ver detalle de ' + v.plate" (click)="view.emit({ vehicle: v, event: $event })"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.eye" /></svg></button></span></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <div class="foot"><app-pagination [page]="page" [always]="true" (pageChange)="source().loadList({ page: $event })" /></div>
            }
          }
        </app-resource-state>
      </section>
  `,
})
export class VehicleInventoryComponent {
  private readonly access = inject(AccessPolicy);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly anchor = viewChild<ElementRef<HTMLElement>>('rowsAnchor');

  readonly source = input.required<VehicleInventory>();
  readonly readOnly = input(false);
  readonly view = output<{ readonly vehicle: Vehicle; readonly event: Event }>();
  readonly register = output<Event>();
  readonly efficiency = output<{ readonly vehicle: Vehicle; readonly event: Event }>();
  readonly ficha = output<Event>();
  /** La estimación por referencia está disponible (la decide el servidor); sin ella no hay botón. */
  readonly canEstimate = input(false);
  /** La empresa apagó la estimación: la acción se ve deshabilitada con su nota. */
  readonly estimateOff = input(false);
  protected readonly offNote = 'La estimación está desactivada para tu empresa. Actívala en Configuración.';
  readonly estimate = output<Event>();

  protected readonly icons = ICONS;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly sourceLabels = SOURCE_LABELS;
  protected readonly fuelOptions = FUEL_OPTIONS;
  protected readonly fuelText = fuelLabel;
  protected readonly ownershipLabels = OWNERSHIP_LABELS;
  protected readonly ownershipOptions = (Object.keys(OWNERSHIP_LABELS) as VehicleOwnership[]).map((value) => ({ value, label: OWNERSHIP_LABELS[value] }));
  protected readonly scopeLabels = SCOPE_SHORT_LABELS;
  protected readonly scopeColor = SCOPE_COLORS;
  protected readonly originLabels = ORIGIN_LABELS;
  protected readonly valueText = efficiencyListText;
  protected readonly fullText = efficiencyText;
  protected readonly count = formatCount;
  protected readonly unrecognized = isUnrecognizedConfiguration;
  protected readonly unrecognizedText = UNRECOGNIZED_CONFIGURATION;
  protected readonly unrecognizedHint = UNRECOGNIZED_CONFIGURATION_HINT;
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly filtersOpen = signal(false);
  protected readonly canManage = computed(() => !this.readOnly() && this.access.can('vehicles:manage'));
  protected readonly activeFilters = computed(() => Object.values(this.source().filter()).filter(Boolean).length);
  protected readonly hasFilter = computed(() => this.activeFilters() > 0);

  constructor() {
    // El campo de búsqueda sigue al filtro del servidor (p. ej. al cambiar de empresa o quitar filtros).
    effect(() => {
      const search = this.source().filter().search ?? '';

      untracked(() => this.search.setValue(search, { emitEvent: false }));
    });

    // Las filas por página salen del alto que queda en el área de contenido; la consola de plataforma no lo ajusta.
    effect((onCleanup) => {
      const anchor = this.anchor()?.nativeElement;

      if (!anchor || this.readOnly()) return;

      const stop = watchFit(this.host.nativeElement, anchor, Array.from(this.host.nativeElement.querySelectorAll('.kpis, .tools')), (below) => untracked(() => this.source().setPageSize?.(below === null ? DEFAULT_ROWS : rowsFor(below))));

      onCleanup(stop);
    });

    this.search.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef))).subscribe((value) => this.applyFilter({ search: value.trim() || undefined }));
  }

  protected typeText(v: Vehicle): string {
    return vehicleTypeLabel(v, this.source().catalog.data()?.items);
  }

  /** Tooltip del alcance: qué significa hoy para este vehículo (sin clasificar = propiedad sin declarar). */
  protected scopeTitle(v: Vehicle): string {
    return v.ghgScope === 'UNCLASSIFIED' ? 'Sin clasificar: declara la propiedad del vehículo para ubicar sus emisiones en un alcance.' : v.ghgScope === 'SCOPE_1' ? 'Alcance 1: flota propia.' : 'Alcance 3, categoría 4: transporte contratado.';
  }

  protected plateNote(v: Vehicle): string {
    return [v.plateOriginal !== v.plate ? `Como llegó: ${v.plateOriginal}` : null, v.source === 'IMPORT' ? `Origen: ${SOURCE_LABELS.IMPORT}` : null].filter(Boolean).join(' · ');
  }

  protected tiles(s: VehicleSummary): readonly Tile[] {
    return [
      { id: 'registered', label: 'Registrados', value: s.registered, icon: ICONS.truck, tone: '', action: () => this.applyStatus(undefined) },
      { id: 'inactive', label: 'Inactivos', value: s.inactive, icon: ICONS.off, tone: 'neutral', action: () => this.applyStatus('INACTIVE') },
    ];
  }

  protected applyFilter(change: Partial<VehicleFilter>): void {
    this.source().loadList({ filter: { ...this.source().filter(), ...change } });
  }

  protected applyStatus(status: VehicleStatus | undefined): void {
    this.applyFilter({ status });
  }

  protected clearFilters(): void {
    this.search.setValue('', { emitEvent: false });
    this.source().loadList({ filter: {} });
  }
}
