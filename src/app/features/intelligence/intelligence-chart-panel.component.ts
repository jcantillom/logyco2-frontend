import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, input, signal, untracked, viewChild } from '@angular/core';
import { fitRows } from './intelligence-fit';
import { ChartSeries } from '../../shared/ui/charts/chart-model';
import { TrendChartComponent } from '../../shared/ui/charts/trend-chart.component';

/** Mínimo de filas por página de la tabla alternativa del gráfico; con más alto disponible caben más (la tabla nunca desplaza). */
export const CHART_TABLE_PAGE = 5;

/**
 * Gráfico de evolución con su alternativa en texto: un botón alterna el gráfico y una tabla paginada con los mismos puntos (la más reciente primero),
 * para quien no puede usar el gráfico. El gráfico ocupa el alto disponible (la caja que lo contiene lo acota a ≈320 px).
 */
@Component({
  selector: 'app-intelligence-chart-panel',
  imports: [TrendChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; gap: 4px; }
      .bar { display: flex; justify-content: flex-end; }
      .toggle { padding: 0; border: 0; background: none; font: inherit; font-size: 0.76rem; font-weight: 700; color: var(--c-accent); cursor: pointer; }
      .toggle:hover { text-decoration: underline; }
      .toggle:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .plot { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
      table { width: 100%; border-collapse: collapse; font-size: max(var(--fs-body-floor, 0rem), 0.78rem); }
      caption { padding: 0 0 4px; text-align: left; font-size: max(var(--fs-floor, 0rem), 0.72rem); color: var(--c-mu); }
      th, td { padding: 4px 10px; border-bottom: 1px solid var(--c-bd); text-align: right; font-variant-numeric: tabular-nums; color: var(--c-head); }
      th:first-child, td:first-child { text-align: left; }
      thead th { background: var(--c-s2); font-size: 0.7rem; font-weight: 700; color: var(--c-mu); }
      tbody th { font-weight: 600; }
      td.note { text-align: left; color: var(--c-mu); font-size: 0.7rem; }
      .pg { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 6px; font-size: max(var(--fs-floor, 0rem), 0.74rem); color: var(--c-mu); }
      .pg div { display: inline-flex; gap: 6px; }
      .pg button { min-height: 28px; padding: 0 10px; border: 1px solid var(--c-bd); border-radius: 8px; background: var(--c-sf); font: inherit; font-size: max(var(--fs-floor, 0rem), 0.74rem); font-weight: 600; color: var(--c-head); cursor: pointer; }
      .pg button:disabled { opacity: 0.4; cursor: not-allowed; }
      .pg button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
    `,
  ],
  template: `
    <div class="bar">
      <button type="button" class="toggle" data-testid="chart-toggle" [attr.aria-pressed]="asTable()" (click)="toggle()">{{ asTable() ? 'Ver gráfico' : 'Ver como tabla' }}</button>
    </div>
    @if (asTable()) {
      <div class="plot" data-testid="chart-table" #tableBox>
        <table>
          <caption>{{ ariaLabel() }}: del dato más reciente al más antiguo</caption>
          <thead><tr><th scope="col">Período</th><th scope="col">{{ valueHeader() }}</th>@if (hasNotes()) { <th scope="col">Detalle</th> }</tr></thead>
          <tbody>
            @for (r of pageRows(); track r.index) {
              <tr><th scope="row">{{ r.label }}</th><td>{{ r.value }}</td>@if (hasNotes()) { <td class="note">{{ r.note }}</td> }</tr>
            }
          </tbody>
        </table>
        @if (rows().length > pageSize()) {
          <div class="pg" role="group" aria-label="Paginación de la tabla">
            <span role="status" aria-live="polite">{{ from() }}–{{ to() }} de {{ rows().length }}</span>
            <div>
              <button type="button" data-testid="chart-table-prev" [disabled]="page() <= 1" (click)="page.set(page() - 1)">Más recientes</button>
              <button type="button" data-testid="chart-table-next" [disabled]="page() >= pages()" (click)="page.set(page() + 1)">Anteriores</button>
            </div>
          </div>
        }
      </div>
    } @else {
      <div class="plot">
        <app-trend-chart kind="line" [area]="true" [fill]="true" [labelGap]="40" [labels]="labels()" [series]="series()" [fitRange]="fitRange()" [notes]="notes()" [markLast]="mark()" [ariaLabel]="ariaLabel()" />
      </div>
    }
  `,
})
export class IntelligenceChartPanelComponent {
  readonly labels = input.required<readonly string[]>();
  readonly series = input.required<readonly ChartSeries[]>();
  readonly notes = input<readonly (string | null)[]>([]);
  readonly mark = input<string | null>(null);
  readonly fitRange = input(false);
  readonly ariaLabel = input.required<string>();
  /** Encabezado de la columna del valor (p. ej. «COP/galón» o «Índice»). */
  readonly valueHeader = input('Valor');
  readonly valueFormat = input<(value: number) => string>((value) => String(value));

  private readonly tableBox = viewChild<ElementRef<HTMLElement>>('tableBox');
  /** Filas que caben: el alto de la caja menos lo que no son filas (título, encabezado y paginación). */
  protected readonly pageSize = fitRows(this.tableBox, 'tbody tr', 0, CHART_TABLE_PAGE, 29, () => {
    const box = this.tableBox()?.nativeElement;
    const table = box?.querySelector('table');
    const body = table?.querySelector('tbody');
    const pager = box?.querySelector<HTMLElement>('.pg');

    return table && body ? table.offsetHeight - body.offsetHeight + (pager?.offsetHeight ?? 36) : 0;
  });
  protected readonly asTable = signal(false);
  protected readonly page = signal(1);
  protected readonly rows = computed(() => {
    const values = this.series()[0]?.values ?? [];
    const notes = this.notes();
    const format = this.valueFormat();

    return this.labels()
      .map((label, index) => ({ index, label: label.replace('\n', ' '), value: format(values[index] ?? 0), note: notes[index] ?? '' }))
      .reverse();
  });
  protected readonly hasNotes = computed(() => this.rows().some((r) => r.note));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.rows().length / this.pageSize())));
  protected readonly pageRows = computed(() => this.rows().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  protected readonly from = computed(() => (this.rows().length === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1));
  protected readonly to = computed(() => Math.min(this.rows().length, this.page() * this.pageSize()));

  constructor() {
    // Si el alto cambia y la página actual ya no existe, se vuelve a la última.
    effect(() => {
      const last = this.pages();

      untracked(() => this.page.update((p) => Math.min(p, last)));
    });
  }

  protected toggle(): void {
    this.page.set(1);
    this.asTable.update((v) => !v);
  }
}
