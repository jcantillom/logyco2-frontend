import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FreightVehicle, VehicleFamily, VehicleRegulation } from '../../domain/models/emissions';
import { watchFit } from '../../shared/ui/fit-height';
import { VehicleDiagramComponent } from '../../shared/ui/vehicle-diagram/vehicle-diagram.component';
import { axlesLabel, formatKg, pbvMax, safeHttpUrl } from './emissions.format';
import { DEFAULT_VEHICLE_ROWS, vehicleRowsFor } from './vehicle-table.fit';

type FamilyFilter = 'ALL' | VehicleFamily;

const FILTERS: readonly { value: FamilyFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'RIGID', label: 'Camiones rígidos' },
  { value: 'TRACTOR', label: 'Tractocamiones' },
  { value: 'TRAILER', label: 'Remolques' },
  { value: 'BALANCED_TRAILER', label: 'Remolques balanceados' },
];

/**
 * Configuraciones de vehículos de carga en una sola tabla: filtros por familia (con su cantidad), búsqueda por código, una fila por
 * configuración (dibujo, código, nombre, ejes, PBV máximo y tolerancia) que abre el detalle, y paginador. Las filas por página salen del alto
 * que queda en el área de contenido (`watchFit`); sin medida (ventanas bajas o angostas, donde la página se desplaza) se usa un valor fijo.
 */
@Component({
  selector: 'app-vehicle-table',
  imports: [VehicleDiagramComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; min-width: 0; }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: clamp(6px, 1vh, 10px) 0 clamp(6px, 1vh, 10px); }
    .chips { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-s2); }
    .chips button { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 0; border-radius: 7px; background: none; color: var(--c-mu); font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
    .chips button[aria-pressed='true'] { background: var(--c-primary); color: var(--c-gray-50); }
    .chips b { font-weight: 700; font-variant-numeric: tabular-nums; opacity: 0.8; }
    .search { flex: 1 1 200px; max-width: 280px; margin-left: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.86rem; font-variant-numeric: tabular-nums; }
    th, td { padding: 0 10px; height: 44px; text-align: left; border-bottom: 1px solid var(--c-bd); vertical-align: middle; }
    thead th { height: 34px; background: var(--c-s2); font-size: 0.74rem; font-weight: 700; color: var(--c-mu); }
    td.thumb { width: 104px; }
    td.name { width: 44%; max-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    th.n, td.n { text-align: right; }
    app-vehicle-diagram { --diagram-max-h: 30px; }
    tbody th { font-weight: 400; }
    .code { padding: 3px 9px; border: 0; border-radius: 6px; border-left: 3px solid var(--c-primary); background: color-mix(in srgb, var(--c-primary) 20%, var(--c-sf)); color: var(--c-head); font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
    tbody tr:hover td, tbody tr:hover th { background: var(--c-s2); }
    .pending { color: var(--c-mu); }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 8px; font-size: 0.78rem; color: var(--c-mu); }
    .foot p { margin: 0; min-width: 0; }
    .pager { display: inline-flex; align-items: center; gap: 8px; }
    .empty { margin: 14px 0; color: var(--c-mu); }
    @media (max-width: 767px) { .opt { display: none; } td.thumb { width: 84px; } }
  `],
  template: `
    <div class="toolbar">
      <div class="chips" role="group" aria-label="Filtrar por tipo de vehículo">
        @for (f of filters(); track f.value) {
          <button type="button" [attr.aria-pressed]="family() === f.value" [attr.data-testid]="'filter-' + f.value" (click)="pickFamily(f.value)">{{ f.label }} <b>{{ f.count }}</b></button>
        }
      </div>
      <div class="field search">
        <label class="sr-only" for="vehicle-search">Buscar por código</label>
        <input #search id="vehicle-search" class="input" type="search" autocomplete="off" placeholder="Buscar por código (C3S3)" data-testid="vehicle-search" [value]="query()" (input)="setQuery(search.value)" />
      </div>
    </div>
    <p class="sr-only" role="status" aria-live="polite" data-testid="vehicle-count">{{ matches().length }} vehículos</p>
    <div #anchor>
      @if (matches().length > 0) {
        <table data-testid="vehicle-table">
          <caption class="sr-only">Configuraciones de vehículos de carga</caption>
          <thead><tr><th scope="col"><span class="sr-only">Dibujo</span></th><th scope="col">Código</th><th scope="col" class="opt">Nombre</th><th scope="col" class="n">Ejes</th><th scope="col" class="n">PBV máx.</th><th scope="col" class="n opt">Tolerancia</th></tr></thead>
          <tbody>
            @for (v of rows(); track v.code) {
              <tr data-testid="table-row">
                <td class="thumb">@if (v.regulatory) { <app-vehicle-diagram [vehicle]="v" /> }</td>
                <th scope="row"><button type="button" class="code" [attr.aria-label]="'Ver características de ' + v.code" data-testid="table-open" (click)="chosen.emit({ vehicle: v, event: $event })">{{ v.code }}</button></th>
                <td class="name opt" [attr.title]="v.name">{{ v.name }}</td>
                <td class="n" data-testid="vehicle-axles">{{ axles(v) }}</td>
                <td class="n" [class.pending]="pbvOf(v) === null" data-testid="vehicle-pbv">{{ pbv(v) }}</td>
                <td class="n opt">{{ tolerance(v) }}</td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="empty" data-testid="vehicles-empty">Ningún vehículo coincide con el filtro.</p>
      }
    </div>
    <div class="foot">
      <p data-testid="regulation">
        Fuente normativa:
        @if (regulationUrl(); as url) { <a [href]="url" target="_blank" rel="noopener noreferrer">{{ regulation().name }}</a> } @else { {{ regulation().name }} }
        ({{ regulation().entity }}).
      </p>
      @if (pages() > 1) {
        <nav class="pager" aria-label="Páginas de vehículos">
          <span data-testid="page-range">{{ range() }}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="page-prev" [disabled]="page() === 0" (click)="go(-1)">Anterior</button>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="page-next" [disabled]="page() >= pages() - 1" (click)="go(1)">Siguiente</button>
        </nav>
      }
    </div>
  `,
})
export class VehicleTableComponent {
  readonly vehicles = input.required<readonly FreightVehicle[]>();
  readonly regulation = input.required<VehicleRegulation>();
  readonly chosen = output<{ vehicle: FreightVehicle; event: Event }>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly anchor = viewChild<ElementRef<HTMLElement>>('anchor');

  protected readonly family = signal<FamilyFilter>('ALL');
  protected readonly query = signal('');
  protected readonly page = signal(0);
  protected readonly pageSize = signal(DEFAULT_VEHICLE_ROWS);
  protected readonly regulationUrl = computed(() => safeHttpUrl(this.regulation().url));
  protected readonly filters = computed(() => FILTERS.map((f) => ({ ...f, count: f.value === 'ALL' ? this.vehicles().length : this.vehicles().filter((v) => v.family === f.value).length })).filter((f) => f.value === 'ALL' || f.count > 0));
  protected readonly matches = computed(() => {
    const family = this.family();
    const text = this.query().trim().toLowerCase();

    return this.vehicles().filter((v) => (family === 'ALL' || v.family === family) && (text === '' || v.code.toLowerCase().includes(text) || v.designation.toLowerCase().includes(text)));
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.matches().length / this.pageSize())));
  /** La página pedida, recortada a las que existen (al ensanchar la ventana hay menos páginas). */
  private readonly current = computed(() => Math.min(this.page(), this.pages() - 1));
  protected readonly rows = computed(() => this.matches().slice(this.current() * this.pageSize(), (this.current() + 1) * this.pageSize()));
  protected readonly range = computed(() => `${this.current() * this.pageSize() + 1}–${Math.min(this.matches().length, (this.current() + 1) * this.pageSize())} de ${this.matches().length}`);

  constructor() {
    effect((onCleanup) => {
      const anchor = this.anchor()?.nativeElement;

      if (!anchor) return;

      onCleanup(watchFit(this.host, anchor, Array.from(this.host.querySelectorAll('.toolbar')), (below) => untracked(() => this.pageSize.set(vehicleRowsFor(below)))));
    });
  }

  protected axles = axlesLabel;
  protected pbvOf = pbvMax;
  protected pbv(v: FreightVehicle): string {
    const max = pbvMax(v);

    return max === null ? 'Sin dato verificado' : formatKg(max);
  }
  protected tolerance(v: FreightVehicle): string {
    return v.toleranceKg === null ? '—' : formatKg(v.toleranceKg);
  }

  protected pickFamily(value: FamilyFilter): void {
    this.family.set(value);
    this.page.set(0);
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.page.set(0);
  }

  protected go(step: number): void {
    this.page.set(this.current() + step);
  }
}
