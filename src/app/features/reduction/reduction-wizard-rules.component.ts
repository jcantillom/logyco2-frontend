import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { BaselinePreview } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { FieldErrors, RULE_FIELDS, RuleField, WizardForm, baseOf, parseNumber } from './reduction-wizard.model';
import { WIZARD_STYLES } from './reduction-wizard.styles';
import { WizardTier } from './reduction-wizard.viewport';
import { REDUCTION_STYLES } from './reduction.styles';
import { measureFor, measureText } from './reduction.view';

/**
 * Paso 3 · Alcance y reglas. El alcance de la medición (lo que informa el servidor: solo lo que sale de tus viajes, TTW) y las reglas con las que se juzga el avance:
 * significancia, tolerancias, cobertura mínima y crecimiento sin medidas. Cada una parte de su valor por defecto, con su explicación, y solo se envía si la cambias.
 * El plan no filtra por combustible ni vehículo: eso se acota por iniciativa. Presentacional.
 */
@Component({
  selector: 'app-reduction-wizard-rules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    WIZARD_STYLES,
    `
      @container (min-width: 641px) { .step { grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); } }
      .compact .lead { display: none; }
      .rules { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }
      .rules li { display: grid; grid-template-columns: minmax(0, 1fr) 118px; gap: 0 12px; align-items: start; padding-bottom: 7px; border-bottom: 1px solid var(--c-bd); }
      .rules li:last-child { border-bottom: 0; padding-bottom: 0; }
      .rules .what .hint { margin-top: 1px; }
      .rules .val { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
      .rules .wide { grid-column: 1 / -1; }
      .rules .input { padding: 4px 8px; min-height: 34px; }
      .unit { font-size: 0.8rem; color: var(--c-mu); white-space: nowrap; }
      .zone { display: flex; height: 26px; border-radius: 8px; overflow: hidden; gap: 2px; }
      .zone span { display: flex; align-items: center; justify-content: center; min-width: 0; font-size: 0.75rem; font-weight: 750; white-space: nowrap; overflow: hidden; }
      .zone .ok { background: color-mix(in srgb, var(--c-secondary) 22%, var(--c-sf)); color: var(--c-head); }
      .zone .risk { background: var(--c-warning-bg); color: var(--c-warning); }
      .zone .off { background: var(--c-danger-bg); color: var(--c-danger); }
      .zone-legend { display: grid; gap: 3px; margin: 0; padding: 0; list-style: none; font-size: 0.82rem; color: var(--c-text2); }
      .zone-legend b { color: var(--c-head); }
      .card.scope { display: grid; gap: 4px; padding: 10px 14px; }
      .card.scope p { margin: 0; font-size: 0.84rem; color: var(--c-text2); line-height: 1.4; }
      .card.scope b { color: var(--c-head); }
      .card.tol { display: grid; gap: 8px; padding: 10px 14px; }
    `,
  ],
  template: `
    <div class="step" [class.compact]="tier() === 'compact'" data-testid="step-rules">
      <div class="col">
        <h3>Reglas para juzgar tu avance</h3>
        <p class="lead">Cada regla parte de un valor por defecto. Déjalo si no tienes un motivo para cambiarlo.</p>
        <ul class="rules" data-testid="rules">
          @for (r of fields; track r.key) {
            <li>
              <div class="what">
                <label class="lbl" [for]="'wz-rule-' + r.key">{{ r.label }}</label>
                <p class="hint" [id]="'wz-rule-' + r.key + '-help'">{{ r.help }}@if (r.defaultText) { <span> Por defecto: {{ r.defaultText }} {{ r.unit }}.</span> }</p>
              </div>
              <div class="val">
                <div class="row">
                  <input [id]="'wz-rule-' + r.key" class="input" type="text" inputmode="decimal" autocomplete="off" [attr.data-testid]="'rule-' + r.key" [value]="form()[r.key]" [attr.aria-invalid]="!!errors()[r.key]" [attr.aria-describedby]="'wz-rule-' + r.key + '-help'" (input)="set(r, $event)" />
                  <span class="unit">{{ r.unit }}</span>
                </div>
                @if (changed(r)) { <button type="button" class="link-btn" [attr.data-testid]="'reset-' + r.key" [attr.aria-label]="'Restablecer ' + r.label" (click)="reset(r)">Restablecer</button> }
              </div>
              @if (errors()[r.key]; as e) { <p class="err wide" role="alert" [attr.data-testid]="'error-' + r.key">{{ e }}</p> }
            </li>
          }
        </ul>
      </div>

      <div class="col grow">
        <section class="card scope" aria-labelledby="wz-scope" data-testid="scope-card">
          <h3 id="wz-scope">Qué mide tu plan</h3>
          <p><b>{{ scopeLabel() }}</b></p>
          <p>Cubre todos tus viajes calculados. Después podrás acotar cada iniciativa por combustible, configuración o vehículos.</p>
        </section>

        <section class="card tol" aria-labelledby="wz-tol" data-testid="tolerance-card">
          <h3 id="wz-tol">Cómo se lee tu avance</h3>
          @if (zones(); as z) {
            <div class="zone" role="img" [attr.aria-label]="zoneLabel()" data-testid="zone">
              <span class="ok" [style.flex-grow]="z.ok">Vas al ritmo</span>
              <span class="risk" [style.flex-grow]="z.risk">En riesgo</span>
              <span class="off" [style.flex-grow]="z.off">Fuera de ritmo</span>
            </div>
            <ul class="zone-legend">
              <li>Hasta <b>{{ pct(z.okPct) }}</b> por encima de lo esperado: vas al ritmo.</li>
              <li>Entre <b>{{ pct(z.okPct) }}</b> y <b>{{ pct(z.riskPct) }}</b>: en riesgo.</li>
              <li>Más de <b>{{ pct(z.riskPct) }}</b>: fuera de ritmo.</li>
              @if (tier() !== 'compact' && example(); as e) { <li data-testid="tolerance-example">{{ e }}</li> }
            </ul>
          } @else {
            <p class="hint" data-testid="zone-empty">Escribe las dos tolerancias para ver cómo se leería tu avance.</p>
          }
        </section>
      </div>
    </div>
  `,
})
export class ReductionWizardRulesComponent {
  readonly form = input.required<WizardForm>();
  readonly preview = input<BaselinePreview | null>(null);
  readonly errors = input<FieldErrors>({});
  readonly tier = input<WizardTier>('normal');
  readonly patch = output<Partial<WizardForm>>();

  protected readonly fields = RULE_FIELDS;
  protected readonly scopeLabel = computed(() => this.preview()?.methodology.scopeLabel ?? 'Kg CO₂ por combustión en el vehículo, sin CH₄ ni N₂O');

  /** Las dos tolerancias, si son válidas, con sus pesos para dibujar la franja (la zona «fuera de ritmo» es el resto, de largo fijo). */
  protected readonly zones = computed(() => {
    const ok = parseNumber(this.form().tolOk);
    const risk = parseNumber(this.form().tolRisk);

    if (ok === null || risk === null || ok < 0 || risk < ok) return null;

    const span = Math.max(risk, 1);

    return { okPct: ok, riskPct: risk, ok: Math.max(ok, 0.001) / span, risk: Math.max(risk - ok, 0.001) / span, off: 0.35 };
  });
  protected readonly zoneLabel = computed(() => {
    const z = this.zones();

    return z ? `Hasta ${formatDecimal(z.okPct, 1)} % vas al ritmo; hasta ${formatDecimal(z.riskPct, 1)} % estás en riesgo; más es fuera de ritmo.` : '';
  });
  /** Qué significa la tolerancia en cifras de tu línea base (solo se calcula sobre el dato real del año elegido). */
  protected readonly example = computed(() => {
    const base = baseOf(this.form(), { preview: this.preview(), references: [] });
    const ok = parseNumber(this.form().tolOk);

    if (base === null || ok === null || ok < 0) return null;

    const measure = measureFor(this.form().targetKind);

    return `Con tu línea base de ${measureText(base, measure)}, ${formatDecimal(ok, 1)} % son ${measureText((base * ok) / 100, measure)}.`;
  });

  protected pct = (v: number): string => `${formatDecimal(v, 1)} %`;

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected changed(r: RuleField): boolean {
    return this.form()[r.key].trim() !== r.defaultText;
  }

  protected set(r: RuleField, event: Event): void {
    this.patch.emit({ [r.key]: this.val(event) } as Partial<WizardForm>);
  }

  protected reset(r: RuleField): void {
    this.patch.emit({ [r.key]: r.defaultText } as Partial<WizardForm>);
  }
}
