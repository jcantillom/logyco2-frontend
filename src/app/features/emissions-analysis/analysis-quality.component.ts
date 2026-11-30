import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { AnalysisTier, originGroups, pctText, qualityMessage } from './emissions-analysis.view';

const R = 40;
const C = 2 * Math.PI * R;

/**
 * «Calidad del dato»: anillo de completitud (viajes calculados de los elegibles, el % del servidor) y el origen real del dato en tres grupos (medido · declarado ·
 * estimado por referencia) con su % de las emisiones. El mensaje no califica («alta», «verificada»): dice lo que hay, incluida la estimación por referencia y los
 * viajes sin calcular. Cada grupo lleva ícono distinto Y texto. Presentacional.
 */
@Component({
  selector: 'app-analysis-quality',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      .content { display: flex; flex-direction: column; gap: 6px; height: 100%; min-height: 0; }
      .top { display: flex; flex: 1 1 0; align-items: center; gap: 12px; min-height: 0; }
      .ring { flex: none; height: 100%; max-height: 104px; aspect-ratio: 1; min-height: 0; }
      .ring svg { display: block; width: 100%; height: 100%; }
      .track { fill: none; stroke: var(--c-s3); stroke-width: 11; }
      .arc { fill: none; stroke: var(--c-primary); stroke-width: 11; stroke-linecap: round; }
      .pct { text-anchor: middle; fill: var(--c-head); font-size: 22px; font-weight: 780; font-variant-numeric: tabular-nums; }
      .cap { text-anchor: middle; fill: var(--c-text2); font-size: 8.5px; font-weight: 600; }
      ul { flex: 1 1 0; min-width: 0; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; justify-content: center; gap: 4px; }
      li { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 0.84rem; color: var(--c-text2); }
      li b { font-variant-numeric: tabular-nums; color: var(--c-head); white-space: nowrap; }
      li span.t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      li svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      li.measured svg, li.declared svg { color: var(--c-success); }
      li.estimated svg { color: var(--c-warning); }
      .msg { display: flex; flex: none; gap: 8px; margin: 0; padding: 5px 10px; border-radius: var(--radius-sm); background: var(--c-s2); font-size: 0.78rem; line-height: 1.3; color: var(--c-text2); }
      .msg svg { flex: none; width: 15px; height: 15px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
      .msg span { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      :host(.compact) .msg span { -webkit-line-clamp: 2; line-clamp: 2; }
      .sk-body { display: block; height: 100%; min-height: 60px; }
    `,
  ],
  host: { '[class.compact]': "tier() === 'compact'" },
  template: `
    <section class="blk" aria-labelledby="ql-title" data-testid="quality" [attr.aria-busy]="busy()">
      <div class="head"><h2 id="ql-title">Calidad del dato</h2></div>
      <div class="body" [class.busy]="busy()">
        @if (!analysis()) {
          <span class="skeleton sk-body" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span>
        } @else {
          <div class="content">
            <div class="top">
              <div class="ring">
                <svg viewBox="0 0 100 100" role="img" [attr.aria-label]="ringLabel()" data-testid="quality-ring">
                  <circle class="track" cx="50" cy="50" [attr.r]="r" />
                  @if (arc(); as dash) { <circle class="arc" cx="50" cy="50" [attr.r]="r" [attr.stroke-dasharray]="dash" transform="rotate(-90 50 50)" /> }
                  <text class="pct" x="50" y="52" data-testid="quality-pct">{{ completeness() }}</text>
                  <text class="cap" x="50" y="64">Completitud</text>
                  <text class="cap" x="50" y="73">del período</text>
                </svg>
              </div>
              <ul data-testid="quality-origins">
                @for (g of groups(); track g.id) {
                  <li [class]="g.id" data-testid="quality-origin">
                    @switch (g.id) {
                      @case ('measured') { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> }
                      @case ('declared') { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h9l3 3v13H6zM9 12h6M9 16h6" /></svg> }
                      @default { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3zM12 10v4M12 17.2v.1" /></svg> }
                    }
                    <b>{{ g.text }}</b><span class="t" [attr.title]="g.label">{{ g.label }}</span>
                  </li>
                }
              </ul>
            </div>
            <p class="msg" data-testid="quality-message">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></svg>
              <span [attr.title]="message() + ' ' + verification()">{{ message() }} {{ verification() }}</span>
            </p>
          </div>
        }
      </div>
    </section>
  `,
})
export class AnalysisQualityComponent {
  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly tier = input<AnalysisTier>('normal');
  readonly busy = input(false);

  protected readonly r = R;
  protected readonly groups = computed(() => {
    const a = this.analysis();

    return a ? originGroups(a) : [];
  });
  protected readonly completeness = computed(() => pctText(this.analysis()?.quality.coverage.completenessPct ?? null));
  protected readonly ringLabel = computed(() => {
    const c = this.analysis()?.quality.coverage;

    return c ? `Completitud del período: ${this.completeness()} (${c.calculatedTrips} de ${c.eligibleTrips} viajes elegibles calculados)` : 'Completitud sin dato';
  });
  protected readonly arc = computed(() => {
    const pct = this.analysis()?.quality.coverage.completenessPct ?? null;

    return pct === null || pct <= 0 ? null : `${(Math.min(pct, 100) / 100) * C} ${C}`;
  });
  protected readonly message = computed(() => {
    const a = this.analysis();

    return a ? qualityMessage(a) : '';
  });
  protected readonly verification = computed(() => this.analysis()?.quality.origin.verification ?? '');
}
