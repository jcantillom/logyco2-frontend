import { ChangeDetectionStrategy, Component, ElementRef, computed, input, signal, viewChild } from '@angular/core';
import { formatMoney, formatPct } from './intelligence.format';
import { PANEL_STYLES } from './intelligence.styles';

/** Fila de «Precio de combustibles por ciudad»: ACPM y gasolina unidos por código de municipio. */
export interface CityPriceRow {
  readonly code: string;
  readonly name: string;
  readonly acpm: number | null;
  readonly gasoline: number | null;
  readonly acpmPct: number | null;
}
/** Fila de «Precio del GNCV por departamento». */
export interface GncvPriceRow {
  readonly code: string;
  readonly name: string;
  readonly value: number;
  readonly pct: number | null;
}
export type CitySort = 'name' | 'acpm' | 'gasoline' | 'change';

/** Filas por página del diálogo (fijas: la lista nunca desplaza). */
export const CITIES_PAGE = 8;
const BOGOTA = '11001';
const fold = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const num = (v: number | null): number => v ?? Number.NEGATIVE_INFINITY;

/** Ordena las ciudades: por precio o variación (de mayor a menor) o por nombre con Bogotá primero. */
export function sortCities(rows: readonly CityPriceRow[], sort: CitySort): CityPriceRow[] {
  return [...rows].sort((x, y) =>
    sort === 'acpm' ? num(y.acpm) - num(x.acpm)
    : sort === 'gasoline' ? num(y.gasoline) - num(x.gasoline)
    : sort === 'change' ? num(y.acpmPct) - num(x.acpmPct)
    : x.code === BOGOTA ? -1 : y.code === BOGOTA ? 1 : x.name.localeCompare(y.name, 'es'),
  );
}

/** Diálogo «Todas las ciudades»: la lista completa con filtro, orden y paginación fija (sin desplazamiento interno). */
@Component({
  selector: 'app-intelligence-cities-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    PANEL_STYLES,
    `
      :host { display: contents; }
      .ctable { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      .ctable th { padding: 7px 10px; background: var(--c-s2); font-size: 0.7rem; font-weight: 700; color: var(--c-mu); text-align: right; border-bottom: 1px solid var(--c-bd); }
      .ctable th:first-child, .ctable td:first-child { text-align: left; }
      .ctable th small { display: block; font-weight: 500; }
      .ctable td { padding: 6px 10px; border-bottom: 1px solid var(--c-bd); text-align: right; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .ctable td:first-child { font-weight: 600; }
      .ctable tbody tr { height: 34px; }
      .sortbtn { all: unset; cursor: pointer; display: inline-flex; flex-direction: column; font-weight: 700; }
      .sortbtn.on { color: var(--c-accent); text-decoration: underline; }
      .sortbtn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .chip { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--c-s2); color: var(--c-text2); font-size: 0.7rem; font-weight: 700; }
      .chip.down { background: var(--c-ok-soft); color: var(--c-accent); }
      .chip.up { background: var(--c-s3); color: var(--c-bad); }
      .cityfilter { width: 100%; box-sizing: border-box; margin: 0 0 8px; padding: 6px 10px; border: 1px solid var(--c-bd); border-radius: 8px; font: inherit; font-size: 0.82rem; }
      .pg { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 8px; font-size: 0.78rem; color: var(--c-mu); }
      .pg div { display: inline-flex; gap: 6px; }
      .pg button { min-height: 30px; padding: 0 12px; border: 1px solid var(--c-bd); border-radius: 8px; background: var(--c-sf); font: inherit; font-weight: 600; color: var(--c-head); cursor: pointer; }
      .pg button:disabled { opacity: 0.4; cursor: not-allowed; }
      .pg button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
    `,
  ],
  template: `
    <dialog #dlg class="dialog dialog-pro" aria-labelledby="cities-title" style="width: min(640px, calc(100vw - var(--dlg-left, 0px) - 32px))" data-testid="cities-dialog">
      <header class="dp-head">
        <span class="dp-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" /></svg></span>
        <div><h2 id="cities-title">{{ title() }}</h2><p>Último dato disponible · {{ period() }}</p></div>
      </header>
      <div class="dialog-body">
        @if (kind() === 'city') {
          <input class="cityfilter" type="search" placeholder="Filtrar ciudad" aria-label="Filtrar por ciudad" [value]="filter()" (input)="onFilter($event)" data-testid="city-filter" />
          <table class="ctable" data-testid="cities-table">
            <caption class="sr-only">Precio del ACPM y de la gasolina por ciudad</caption>
            <thead><tr>
              <th scope="col"><button type="button" class="sortbtn" [class.on]="sort() === 'name'" [attr.aria-pressed]="sort() === 'name'" (click)="setSort('name')">Ciudad</button></th>
              <th scope="col"><button type="button" class="sortbtn" [class.on]="sort() === 'acpm'" [attr.aria-pressed]="sort() === 'acpm'" (click)="setSort('acpm')" title="Ordenar por precio del ACPM">ACPM<small>(COP/galón)</small></button></th>
              <th scope="col"><button type="button" class="sortbtn" [class.on]="sort() === 'gasoline'" [attr.aria-pressed]="sort() === 'gasoline'" (click)="setSort('gasoline')" title="Ordenar por precio de la gasolina">Gasolina<small>(COP/galón)</small></button></th>
              <th scope="col"><button type="button" class="sortbtn" [class.on]="sort() === 'change'" [attr.aria-pressed]="sort() === 'change'" (click)="setSort('change')" title="Variación del ACPM frente a la publicación anterior; ordenar">Var. ACPM</button></th>
            </tr></thead>
            <tbody>
              @for (r of cityPage(); track r.code) {
                <tr><th scope="row" style="text-align: left; font-weight: 600; text-transform: none; letter-spacing: 0; font-size: inherit; background: transparent; color: inherit">{{ r.name }}</th><td>{{ r.acpm === null ? '—' : money(r.acpm) }}</td><td>{{ r.gasoline === null ? '—' : money(r.gasoline) }}</td>
                  <td>@if (r.acpmPct === null) { — } @else { <span class="chip" [class.down]="r.acpmPct < 0" [class.up]="r.acpmPct > 0">{{ pct(r.acpmPct) }}</span> }</td></tr>
              } @empty {
                <tr><td colspan="4">Ninguna ciudad coincide con el filtro.</td></tr>
              }
            </tbody>
          </table>
        } @else {
          <table class="ctable" data-testid="gncv-all-table">
            <caption class="sr-only">Precio del GNCV por departamento</caption>
            <thead><tr><th scope="col">Departamento</th><th scope="col">GNCV<small>(COP/m³)</small></th><th scope="col">Variación mensual</th></tr></thead>
            <tbody>
              @for (r of gncvPage(); track r.code) {
                <tr><th scope="row" style="text-align: left; font-weight: 600; text-transform: none; letter-spacing: 0; font-size: inherit; background: transparent; color: inherit">{{ r.name }}</th><td>{{ money(r.value) }}</td>
                  <td>@if (r.pct === null) { — } @else { <span class="chip" [class.down]="r.pct < 0" [class.up]="r.pct > 0">{{ pct(r.pct) }}</span> }</td></tr>
              }
            </tbody>
          </table>
        }
        @if (total() > pageSize) {
          <div class="pg" role="group" aria-label="Paginación">
            <span role="status" aria-live="polite" data-testid="cities-range">{{ from() }}–{{ to() }} de {{ total() }}</span>
            <div>
              <button type="button" data-testid="cities-prev" [disabled]="page() <= 1" (click)="page.set(page() - 1)">Anterior</button>
              <button type="button" data-testid="cities-next" [disabled]="page() >= pages()" (click)="page.set(page() + 1)">Siguiente</button>
            </div>
          </div>
        }
      </div>
      <div class="dialog-actions"><button type="button" class="btn btn-primary" (click)="close()">Cerrar</button></div>
    </dialog>
  `,
})
export class IntelligenceCitiesDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  readonly kind = input.required<'city' | 'gncv'>();
  readonly cities = input.required<readonly CityPriceRow[]>();
  readonly gncv = input.required<readonly GncvPriceRow[]>();
  readonly title = input.required<string>();
  readonly period = input.required<string>();

  protected readonly pageSize = CITIES_PAGE;
  protected readonly page = signal(1);
  protected readonly sort = signal<CitySort>('name');
  protected readonly filter = signal('');
  private readonly filtered = computed(() => sortCities(this.cities(), this.sort()).filter((r) => fold(r.name).includes(fold(this.filter().trim()))));
  protected readonly total = computed(() => (this.kind() === 'city' ? this.filtered().length : this.gncv().length));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / CITIES_PAGE)));
  protected readonly cityPage = computed(() => this.filtered().slice((this.page() - 1) * CITIES_PAGE, this.page() * CITIES_PAGE));
  protected readonly gncvPage = computed(() => this.gncv().slice((this.page() - 1) * CITIES_PAGE, this.page() * CITIES_PAGE));
  protected readonly from = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * CITIES_PAGE + 1));
  protected readonly to = computed(() => Math.min(this.total(), this.page() * CITIES_PAGE));

  open(): void {
    this.page.set(1);
    this.dialog().nativeElement.showModal();
  }
  protected close(): void {
    this.dialog().nativeElement.close();
  }
  protected setSort(key: CitySort): void {
    this.sort.set(key);
    this.page.set(1);
  }
  protected onFilter(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected readonly money = formatMoney;
  protected readonly pct = formatPct;
}
