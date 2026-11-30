import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { AnalysisDeltaComponent } from './analysis-delta.component';
import { DualAxisChartComponent } from './dual-axis-chart.component';
import { DualDatum } from './dual-axis-chart.model';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { UNIT_T, comparisonView, countText, tonnesText } from './emissions-analysis.view';

/**
 * «Tendencia mensual de emisiones»: barras de CO₂ por mes y la distancia en un segundo eje; con comparación alineada por posición, una barra fantasma por mes. El
 * total del periodo y su variación van en el encabezado. Si el servidor no alinea los meses de la comparación, lo dice en una nota (su `comparison_points_reason`),
 * sin inventar la serie. Los viajes sin fecha no caben en ningún mes: se avisan. Presentacional.
 */
@Component({
  selector: 'app-analysis-trend',
  imports: [AnalysisDeltaComponent, DualAxisChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      .tot { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-end; gap: 0 8px; min-width: 0; font-variant-numeric: tabular-nums; }
      .tot b { font-size: 1.05rem; font-weight: 780; color: var(--c-head); white-space: nowrap; }
      .tot .u { font-size: 0.84rem; font-weight: 600; color: var(--c-text2); }
      .tot .vs { font-size: 0.74rem; color: var(--c-mu); white-space: nowrap; }
      .col { display: flex; flex-direction: column; height: 100%; min-height: 0; }
      app-dual-axis-chart { flex: 1 1 0; min-height: 0; }
      .note { flex: none; margin: 2px 0 0; font-size: 0.76rem; color: var(--c-mu); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .empty { margin: 0; font-size: 0.86rem; color: var(--c-mu); }
      .sk-body { display: block; height: 100%; min-height: 60px; }
    `,
  ],
  template: `
    <section class="blk" aria-labelledby="tr-title" data-testid="trend" [attr.aria-busy]="busy()">
      <div class="head">
        <h2 id="tr-title">Tendencia mensual de emisiones</h2>
        @if (analysis(); as a) {
          <div class="tot" data-testid="trend-total">
            <b>{{ tonnes(a.totals.kgCo2) }}</b><span class="u">{{ unit }}</span>
            <app-analysis-delta [pct]="a.comparison.available ? (a.totals.comparison?.deltaPct ?? null) : null" />
            @if (vs(); as text) { <span class="vs">{{ text }}</span> }
          </div>
        }
      </div>
      <div class="body" [class.busy]="busy()">
        @if (!analysis()) {
          <span class="skeleton sk-body" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span>
        } @else if (points().length === 0) {
          <p class="empty" data-testid="trend-empty">Sin meses con datos para estos filtros.</p>
        } @else {
          <div class="col">
            <app-dual-axis-chart [points]="points()" [comparison]="comparison()" />
            @if (note(); as text) { <p class="note" data-testid="trend-note" [attr.title]="text">{{ text }}</p> }
          </div>
        }
      </div>
    </section>
  `,
})
export class AnalysisTrendComponent {
  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly busy = input(false);

  protected readonly unit = UNIT_T;
  protected readonly tonnes = tonnesText;
  protected readonly points = computed<readonly DualDatum[]>(() => (this.analysis()?.monthly.points ?? []).map((p) => ({ label: p.label, kg: p.kgCo2, km: p.distanceKm, partial: p.partial })));
  protected readonly comparison = computed<readonly DualDatum[] | null>(() => {
    const c = this.analysis()?.monthly.comparisonPoints;

    return c && c.length === this.points().length ? c.map((p) => ({ label: p.label, kg: p.kgCo2, km: p.distanceKm, partial: p.partial })) : null;
  });
  protected readonly vs = computed(() => {
    const view = comparisonView(this.analysis());

    return view?.available ? view.text : null;
  });
  /** Nota discreta: por qué no hay serie comparada (motivo del servidor) y cuántos viajes no tienen fecha. */
  protected readonly note = computed(() => {
    const a = this.analysis();

    if (!a) return null;

    const parts: string[] = [];

    if (a.comparison.mode !== 'none' && a.comparison.available && !this.comparison() && a.monthly.comparisonPointsReason) parts.push(a.monthly.comparisonPointsReason);
    if (a.monthly.undated) parts.push(`${countText(a.monthly.undated.trips)} ${a.monthly.undated.trips === 1 ? 'viaje' : 'viajes'} sin fecha (${tonnesText(a.monthly.undated.kgCo2)} ${UNIT_T}) no aparecen en los meses.`);

    return parts.length ? parts.join(' ') : null;
  });
}
