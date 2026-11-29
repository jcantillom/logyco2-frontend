import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { RepeatedTrip, TripPreview } from '../../domain/models/manual-trips';
import { unitLabel } from '../../shared/ui/footprint.format';
import { PreviewStatus } from './trip-logbook.facade';
import { MissingAction, QUALITY_TONE, candidateLabel, co2Display, missingActions } from './trip-logbook.view';
import { distanceText, factorText } from './operations.view';

type Popover = 'quality' | 'factor' | null;

/** Cuántos «Falta…» se muestran: el panel no crece (el resto se resuelve de uno en uno). */
const MISSING_SHOWN = 2;
const EFFICIENCY = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });

/**
 * «Así va a quedar»: lo que el servidor devolvió de la vista previa, tal cual (la pantalla nunca calcula). Presentacional: recibe el estado y avisa qué quiere hacer la persona.
 * Una región `aria-live` aparte resume el resultado para el lector de pantalla sin leer cada fila.
 */
@Component({
  selector: 'app-trip-logbook-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .panel { position: relative; display: grid; align-content: start; gap: 8px; padding: 12px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      h2 { margin: 0; font-size: 0.78rem; font-weight: 750; letter-spacing: 0.04em; text-transform: uppercase; color: var(--c-mu); }
      .busy { opacity: 0.6; transition: opacity 0.15s; }
      .co2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
      .co2 b { font-size: 1.9rem; line-height: 1.1; letter-spacing: -0.03em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .co2 .unit { font-size: 0.95rem; font-weight: 650; color: var(--c-text2); }
      .co2 .tons { font-size: 0.84rem; color: var(--c-mu); font-variant-numeric: tabular-nums; }
      .co2 .none { font-size: 1.15rem; font-weight: 750; color: var(--c-head); }
      .q { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border: 0; border-radius: 999px; font: inherit; font-size: 0.74rem; font-weight: 700; cursor: pointer; }
      .q.ok { background: var(--c-success-bg); color: var(--c-success); }
      .q.info { background: var(--c-info-bg); color: var(--c-info); }
      .q.warn { background: var(--c-warning-bg); color: var(--c-warning); }
      .q.muted { background: var(--c-s3); color: var(--c-text2); }
      dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; margin: 0; font-size: 0.84rem; }
      dt { color: var(--c-mu); }
      dd { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-width: 0; margin: 0; color: var(--c-head); font-weight: 650; font-variant-numeric: tabular-nums; }
      dd .t { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tag { padding: 0 7px; border-radius: 999px; background: var(--c-s3); color: var(--c-text2); font-size: 0.7rem; font-weight: 700; white-space: nowrap; }
      .link { padding: 0; border: 0; background: none; font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; }
      .pop { position: absolute; z-index: 30; inset-inline: 10px; margin: 0; padding: 8px 10px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-sf); box-shadow: 0 14px 38px color-mix(in srgb, var(--c-head) 20%, transparent); font-size: 0.8rem; color: var(--c-head); }
      .pop { top: 56px; } .pop.low { top: 124px; }
      .pop ul { margin: 4px 0 0; padding-left: 16px; color: var(--c-text2); }
      .note { margin: 0; font-size: 0.8rem; line-height: 1.35; color: var(--c-text2); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .miss { display: grid; gap: 3px; margin: 0; padding: 0; list-style: none; }
      .miss li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; padding: 5px 8px; border-radius: 8px; background: var(--c-warning-bg); color: var(--c-warning); font-size: 0.8rem; }
      .miss li span { flex: 1 1 0; min-width: 0; }
      .rep { display: grid; gap: 4px; padding: 7px 9px; border: 1px solid var(--c-warning); border-radius: 10px; background: var(--c-warning-bg); font-size: 0.8rem; color: var(--c-head); }
      .rep p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rep .acts { display: flex; flex-wrap: wrap; gap: 6px 12px; }
      .err { margin: 0; padding: 7px 9px; border-radius: 10px; background: var(--c-danger-bg); color: var(--c-danger); font-size: 0.82rem; }
      .hint { margin: 0; font-size: 0.86rem; line-height: 1.4; color: var(--c-text2); }
      .spin { display: inline-block; width: 12px; height: 12px; margin-right: 6px; vertical-align: -1px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .spin { animation: none; } .busy { transition: none; } }
    `,
  ],
  template: `
    <section class="panel" aria-labelledby="lb-panel-title" [attr.aria-busy]="status() === 'loading' || status() === 'routing'" data-testid="logbook-panel" tabindex="-1" (keydown.escape)="popover.set(null)">
      <h2 id="lb-panel-title">Así va a quedar</h2>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="panel-live">{{ summary() }}</span>

      @switch (status()) {
        @case ('idle') {
          <p class="hint" data-testid="panel-empty">Aquí verás el CO₂ del viaje, la distancia y de dónde sale cada dato, antes de guardarlo.</p>
          @if (waitingFor().length > 0) { <p class="hint" data-testid="panel-waiting">Para calcular elige {{ waitingText() }}.</p> }
        }
        @case ('error') {
          <p class="err" role="alert" data-testid="panel-error">No se pudo calcular ahora; puede guardar igual. {{ error()?.message }}</p>
        }
        @default {
          @if (preview(); as p) {
            <div [class.busy]="status() === 'loading'" data-testid="panel-result">
              <div class="co2">
                @if (co2(); as c) {
                  <b data-testid="panel-kg">{{ c.kg }}</b><span class="unit">kg CO₂</span><span class="tons" data-testid="panel-tons">{{ c.tons }} t</span>
                } @else {
                  <span class="none" data-testid="panel-kg">Sin calcular</span>
                }
                <button type="button" [class]="'q ' + tone()" aria-haspopup="true" [attr.aria-expanded]="popover() === 'quality'" data-testid="panel-quality" (click)="toggle('quality')">Calidad: {{ p.quality.level }} <span aria-hidden="true">ⓘ</span></button>
              </div>
              @if (popover() === 'quality') {
                <div class="pop" role="note" data-testid="panel-quality-reasons">
                  <b>Calidad del dato: {{ p.quality.level }}</b>
                  <ul>@for (reason of p.quality.reasons; track reason) { <li>{{ reason }}</li> }</ul>
                </div>
              }
            </div>
            <dl [class.busy]="status() === 'loading'">
              <dt>Distancia</dt>
              <dd data-testid="panel-distance">
                @if (status() === 'routing') { <span role="status"><span class="spin" aria-hidden="true"></span>Calculando la ruta…</span> }
                @else if (p.distance.km !== null) {
                  <span class="t">{{ km(p.distance.km) }} km</span>
                  @if (p.distance.sourceLabel) { <span class="tag" data-testid="panel-distance-source">{{ p.distance.sourceLabel }}</span> }
                  @if (p.distance.routeCached) { <span class="tag" data-testid="panel-route-cached">Ruta guardada</span> }
                } @else { <span class="t">Falta</span> }
              </dd>
              <dt>Rendimiento</dt>
              <dd data-testid="panel-efficiency">
                @if (p.efficiency.value !== null && p.efficiency.unit) { <span class="t">{{ efficiency(p) }}</span> @if (p.efficiency.label) { <span class="tag">{{ p.efficiency.label }}</span> } }
                @else if (p.result.methodLabel) { <span class="t">{{ p.result.methodLabel }}</span> }
                @else { <span class="t">—</span> }
              </dd>
              @if (p.factor; as f) {
                <dt>Factor</dt>
                <dd data-testid="panel-factor"><span class="t">{{ factor(f.value) }} {{ f.unit }}</span><button type="button" class="link" aria-haspopup="true" [attr.aria-expanded]="popover() === 'factor'" data-testid="panel-factor-source" (click)="toggle('factor')">Fuente</button></dd>
              }
            </dl>
            @if (popover() === 'factor' && p.factor; as f) {
              <div class="pop low" role="note" data-testid="panel-factor-detail">
                <b>{{ f.sourceName ?? 'Fuente del factor' }}</b>
                <ul>
                  @if (f.sourceDocument) { <li>{{ f.sourceDocument }}</li> }
                  @if (f.referenceYear) { <li>Año de referencia: {{ f.referenceYear }}</li> }
                </ul>
              </div>
            }
            @if (p.result.countedNote; as note) { <p class="note" [attr.title]="note" data-testid="panel-counted-note">{{ note }}</p> }
            @if (missing().length > 0) {
              <ul class="miss" aria-label="Qué falta" data-testid="panel-missing">
                @for (m of missing(); track m.message) {
                  <li><span>{{ m.message }}</span>@if (m.fieldId; as id) { <button type="button" class="link" data-testid="panel-missing-action" (click)="focusField.emit(id)">{{ m.actionLabel }}</button> }</li>
                }
              </ul>
              @if (p.result.status === 'PENDING') { <p class="note" data-testid="panel-pending-note">Puede guardarlo así: quedará «Por completar» y no suma hasta tener el dato.</p> }
            }
          }
        }
      }

      @if (candidates().length > 0) {
        <div class="rep" [attr.role]="serverStopped() ? 'alert' : 'group'" aria-label="Posible viaje repetido" data-testid="panel-repeat">
          <p [attr.title]="firstLabel()">Posible repetido: {{ firstLabel() }}@if (candidates().length > 1) { y {{ candidates().length - 1 }} más }</p>
          <div class="acts">
            <button type="button" class="link" data-testid="panel-repeat-review" (click)="review.emit(candidates()[0].id)">Revisar</button>
            @if (distinctConfirmed()) { <span data-testid="panel-repeat-confirmed">Confirmó que es otro viaje.</span> }
            @else { <button type="button" class="link" #distinctButton data-testid="panel-repeat-distinct" [disabled]="saving()" (click)="distinct.emit()">Es otro viaje distinto</button> }
          </div>
        </div>
      }
    </section>
  `,
})
export class TripLogbookPanelComponent {
  readonly preview = input<TripPreview | null>(null);
  readonly status = input<PreviewStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly waitingFor = input<readonly string[]>([]);
  /** Candidatos que frenó el servidor al guardar (409); si no hay, los que avisó la vista previa. */
  readonly stopped = input<readonly RepeatedTrip[]>([]);
  readonly distinctConfirmed = input(false);
  readonly saving = input(false);

  readonly focusField = output<string>();
  readonly review = output<string>();
  readonly distinct = output<void>();

  protected readonly popover = signal<Popover>(null);
  protected readonly serverStopped = computed(() => this.stopped().length > 0);
  protected readonly candidates = computed<readonly RepeatedTrip[]>(() => (this.stopped().length > 0 ? this.stopped() : (this.preview()?.repeatCandidates ?? [])));
  protected readonly firstLabel = computed(() => (this.candidates()[0] ? candidateLabel(this.candidates()[0]) : ''));
  protected readonly co2 = computed(() => co2Display(this.preview()?.result.status === 'CALCULATED' ? (this.preview()?.result.kgCo2 ?? null) : null));
  protected readonly tone = computed(() => {
    const code = this.preview()?.quality.code;

    return code ? QUALITY_TONE[code] : 'muted';
  });
  protected readonly missing = computed<readonly MissingAction[]>(() => {
    const p = this.preview();

    return p ? missingActions(p).slice(0, MISSING_SHOWN) : [];
  });
  protected readonly waitingText = computed(() => this.waitingFor().join(', '));
  protected readonly summary = computed(() => {
    const p = this.preview();

    if (this.status() === 'error') return 'No se pudo calcular ahora; puede guardar igual.';

    if (this.status() === 'routing') return 'Calculando la ruta.';

    if (!p || this.status() !== 'ready') return '';

    const c = this.co2();

    return c ? `CO₂ estimado: ${c.kg} kilogramos. Calidad del dato: ${p.quality.level}.` : `Sin calcular. ${p.missing[0]?.message ?? ''}`;
  });

  protected readonly km = distanceText;
  protected readonly factor = factorText;

  protected efficiency(p: TripPreview): string {
    const value = EFFICIENCY.format(p.efficiency.value ?? 0);

    return `${value} ${unitLabel(p.efficiency.unit ?? '')}`;
  }

  protected toggle(which: Exclude<Popover, null>): void {
    this.popover.update((current) => (current === which ? null : which));
  }
}
