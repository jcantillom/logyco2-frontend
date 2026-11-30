import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AnalysisRow, EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { AnalysisDeltaComponent } from './analysis-delta.component';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { AnalysisTier, UNIT_T, pctText, rowLabel, shareSentence, tonnesText } from './emissions-analysis.view';

interface Card {
  readonly id: 'fuel' | 'route' | 'configuration';
  readonly label: string;
  readonly icon: string;
  readonly row: AnalysisRow | null;
  readonly empty: string;
  readonly sentence: 'total' | 'period';
}

const ICONS = {
  fuel: 'M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h12M7 8h6M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3',
  route: 'M6 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 18.5H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5',
  configuration: 'M2 6h12v10H2zM14 9h4l3 3v4h-7zM5 19.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M16 19.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
};

/**
 * Tres tarjetas de lectura rápida: principal fuente de emisiones (combustible), ruta de mayor impacto y configuración con mayor aporte. Cada una con su nombre, las
 * t CO₂, la variación frente a la comparación (flecha y texto; sin comparación o fila nueva, nada) y su participación sobre el total filtrado. Sin dato, lo dice.
 */
@Component({
  selector: 'app-analysis-insights',
  imports: [AnalysisDeltaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      :host { display: block; }
      .row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
      @container (max-width: 720px) { .row { grid-template-columns: 1fr; } }
      .card { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'ico lab lab' 'ico name name' 'ico val dl' 'ico sub sub'; column-gap: 12px; align-items: center; min-width: 0; padding: 8px 14px; border: 1px solid var(--c-bd); border-radius: 16px; background: linear-gradient(135deg, var(--c-sf) 55%, color-mix(in srgb, var(--c-ok-soft) 55%, var(--c-sf))); box-shadow: var(--shadow); overflow: hidden; }
      .ico-chip { grid-area: ico; width: 46px; height: 46px; border-radius: 14px; }
      .ico-chip svg { width: 26px; height: 26px; }
      .lab { grid-area: lab; margin: 0; font-size: 0.78rem; font-weight: 600; color: var(--c-text2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .name { grid-area: name; margin: 0; font-size: 1.2rem; font-weight: 780; letter-spacing: -0.02em; color: var(--c-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
      .name.none { font-size: 1rem; font-weight: 650; color: var(--c-mu); }
      .val { grid-area: val; margin: 0; font-size: 0.98rem; font-weight: 700; color: var(--c-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .val .u { font-weight: 600; font-size: 0.86rem; color: var(--c-text2); }
      .val .sh { font-weight: 500; font-size: 0.78rem; color: var(--c-mu); }
      .dl { grid-area: dl; justify-self: end; }
      .sub { grid-area: sub; margin: 0; font-size: 0.78rem; color: var(--c-mu); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      /* Ventana baja: tres líneas (la variación junto al nombre y la participación junto al valor) para que el bloque quepa. */
      :host(.compact) .card { grid-template-areas: 'ico lab lab' 'ico name dl' 'ico val val'; padding: 5px 12px; border-radius: 14px; }
      :host(.compact) .ico-chip { width: 38px; height: 38px; border-radius: 12px; }
      :host(.compact) .ico-chip svg { width: 22px; height: 22px; }
      :host(.compact) .lab { font-size: 0.74rem; }
      :host(.compact) .name { font-size: 1.05rem; }
      :host(.compact) .val { font-size: 0.9rem; }
      :host(.tall) .name { font-size: 1.35rem; }
      :host(.tall) .card { padding-top: 12px; padding-bottom: 12px; }
      .sk-card { height: 82px; border-radius: 16px; }
    `,
  ],
  host: { '[class.compact]': "tier() === 'compact'", '[class.tall]': "tier() === 'tall'" },
  template: `
    <div class="row" data-testid="insights">
      @if (cards(); as list) {
        @for (c of list; track c.id) {
          <article class="card" [attr.aria-label]="c.label" [attr.data-testid]="'insight-' + c.id">
            <span class="ico-chip" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="c.icon" /></svg></span>
            <h2 class="lab">{{ c.label }}</h2>
            @if (c.row; as r) {
              <p class="name" [attr.title]="r.name" data-testid="insight-name">{{ label(r) }}</p>
              <p class="val num"><span data-testid="insight-value">{{ tonnes(r.kgCo2) }} <span class="u">{{ unit }}</span></span>@if (tier() === 'compact') { <span class="sh" data-testid="insight-share"> · {{ short(r) }}</span> }</p>
              <app-analysis-delta class="dl" [pct]="deltaOf(r)" />
              @if (tier() !== 'compact') { <p class="sub" data-testid="insight-share">{{ sentence(r, c) }}</p> }
            } @else {
              <p class="name none">{{ c.empty }}</p>
            }
          </article>
        }
      } @else {
        @for (i of skeleton; track i) { <span class="skeleton sk-card" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span> }
      }
    </div>
  `,
})
export class AnalysisInsightsComponent {
  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly tier = input<AnalysisTier>('normal');

  protected readonly unit = UNIT_T;
  protected readonly skeleton = [1, 2, 3];
  protected readonly tonnes = tonnesText;
  protected readonly label = rowLabel;

  protected readonly cards = computed<readonly Card[] | null>(() => {
    const a = this.analysis();

    if (!a) return null;

    return [
      { id: 'fuel', label: 'Principal fuente de emisiones', icon: ICONS.fuel, row: a.headline.topFuel, empty: 'Sin datos de combustible', sentence: 'total' },
      { id: 'route', label: 'Ruta de mayor impacto', icon: ICONS.route, row: a.headline.topRoute, empty: 'Sin rutas identificadas', sentence: 'total' },
      { id: 'configuration', label: 'Vehículo/configuración con mayor aporte', icon: ICONS.configuration, row: a.headline.topConfiguration, empty: 'Sin configuración conocida', sentence: 'period' },
    ];
  });

  /** La variación solo se muestra con comparación disponible (sin ella el servidor ya entrega `null`). */
  protected deltaOf(row: AnalysisRow): number | null {
    return this.analysis()?.comparison.available ? row.deltaPct : null;
  }

  /** Versión corta de la participación para la tarjeta compacta. */
  protected short(row: AnalysisRow): string {
    return row.sharePct === null ? '' : `${pctText(row.sharePct)} del total`;
  }

  protected sentence(row: AnalysisRow, card: Card): string {
    return shareSentence(row.sharePct, card.sentence) ?? '';
  }
}
