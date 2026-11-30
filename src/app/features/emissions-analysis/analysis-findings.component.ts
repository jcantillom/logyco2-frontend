import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { AnalysisTier, FINDINGS_SHOWN, SEVERITY_TEXT, ctaTarget, topFindings } from './emissions-analysis.view';

/**
 * «Hallazgos accionables»: hasta cuatro tarjetas con los hallazgos que calcula el servidor (los primeros por severidad y prioridad), cada una con su título, el mensaje
 * con las cifras reales y un botón cuyo destino sale del tipo de acción (`cta.kind`); un tipo desconocido no lleva botón. La severidad va con ícono y palabra, no solo
 * con color. Presentacional (el permiso de cargar información decide el destino de «completar datos»).
 */
@Component({
  selector: 'app-analysis-findings',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      :host { display: block; }
      .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      @container (max-width: 820px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @container (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
      .card { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 6px 12px 7px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: var(--shadow); }
      .t { display: flex; align-items: center; gap: 8px; min-width: 0; }
      h3 { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 0.9rem; font-weight: 750; color: var(--c-head); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sev { display: inline-flex; flex: none; align-items: center; gap: 4px; padding: 0 7px; border-radius: 999px; font-size: 0.7rem; font-weight: 700; white-space: nowrap; background: var(--c-s3); color: var(--c-text2); }
      .sev svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
      .sev.warning { background: var(--c-warn-soft); color: var(--c-warning); box-shadow: inset 0 0 0 1px var(--c-dot-warning); }
      .sev.critical { background: var(--c-danger-bg); color: var(--c-danger); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-danger) 50%, transparent); }
      p.m { margin: 0; font-size: 0.78rem; line-height: 1.28; color: var(--c-text2); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
      :host(.tall) p.m { -webkit-line-clamp: 4; line-clamp: 4; font-size: 0.86rem; }
      :host(.tall) .card { padding: 12px 14px; gap: 6px; }
      .cta { align-self: flex-start; margin-top: auto; gap: 6px; min-height: 26px; padding: 0 10px; font-size: 0.8rem; }
      .cta span { font-size: 1rem; line-height: 1; }
      .sec { margin: 0 0 3px; font-size: 0.95rem; font-weight: 750; color: var(--c-head); }
      .sk-card { height: 84px; border-radius: 14px; }
      .empty { margin: 0; padding: 8px 12px; border: 1px dashed var(--c-bd); border-radius: 14px; font-size: 0.84rem; color: var(--c-mu); }
    `,
  ],
  host: { '[class.tall]': "tier() === 'tall'" },
  template: `
    <section aria-labelledby="fd-title" data-testid="findings">
      <h2 id="fd-title" class="sec">Hallazgos accionables</h2>
      @if (!analysis()) {
        <div class="grid">@for (i of skeleton; track i) { <span class="skeleton sk-card" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span> }</div>
      } @else if (items().length === 0) {
        <p class="empty" data-testid="findings-empty">Sin hallazgos para estos filtros: no hay señales que atender.</p>
      } @else {
        <div class="grid" [class.busy]="busy()">
          @for (f of items(); track f.finding.code) {
            <article class="card" [attr.data-testid]="'finding-' + f.finding.code" [attr.aria-label]="f.finding.title">
              <div class="t">
                <h3 [attr.title]="f.finding.title">{{ f.finding.title }}</h3>
                <span class="sev" [class]="f.finding.severity" data-testid="finding-severity">
                  @switch (f.finding.severity) {
                    @case ('critical') { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 17H3zM12 10v4M12 17v.1" /></svg> }
                    @case ('warning') { <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.1" /></svg> }
                    @default { <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></svg> }
                  }
                  {{ severityText[f.finding.severity] }}
                </span>
              </div>
              <p class="m" [attr.title]="f.finding.message">{{ f.finding.message }}</p>
              @if (f.cta; as cta) {
                <a class="btn btn-secondary btn-sm cta" [routerLink]="cta.path" [queryParams]="cta.queryParams" data-testid="finding-cta">{{ cta.label }} <span aria-hidden="true">→</span></a>
              }
            </article>
          }
        </div>
      }
    </section>
  `,
})
export class AnalysisFindingsComponent {
  private readonly access = inject(AccessPolicy);

  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly tier = input<AnalysisTier>('normal');
  readonly busy = input(false);

  protected readonly skeleton = [1, 2, 3, 4];
  protected readonly severityText = SEVERITY_TEXT;
  protected readonly items = computed(() => {
    const a = this.analysis();

    if (!a) return [];

    const canImport = this.access.can('imports:create');

    return topFindings(a.findings, FINDINGS_SHOWN[this.tier()]).map((finding) => ({ finding, cta: ctaTarget(finding, { period: a.period, canImport }) }));
  });
}
