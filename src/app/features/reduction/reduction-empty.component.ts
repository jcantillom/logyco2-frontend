import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { BaselinePreview } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { ReductionNotesComponent } from './reduction-notes.component';
import { REDUCTION_STYLES } from './reduction.styles';
import { qualityNotes } from './reduction.view';

/** Los tres pasos de un plan, en el orden en que se hacen (el orden importa: cada uno parte del anterior). */
const STEPS = [
  { title: 'Línea base', text: 'Eliges el año de referencia: sale de tus viajes.' },
  { title: 'Meta', text: 'Defines cuánto reducir y para qué año.' },
  { title: 'Iniciativas', text: 'Las medidas con las que llegas, con su reducción esperada.' },
] as const;

/**
 * Estado vacío del módulo: la empresa aún no tiene plan. Parte de su propia huella (el año que sugiere la línea base en vivo), explica en tres pasos cómo se arma
 * un plan, es honesto con lo que la huella aún no puede mostrar (rendimiento de referencia, viajes por completar) y ofrece crear el primero. El asistente de
 * creación no vive aquí: el botón solo lo pide (`create`). Presentacional.
 */
@Component({
  selector: 'app-reduction-empty',
  imports: [RouterLink, ReductionNotesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: block; min-width: 0; container-type: inline-size; }
      .empty { display: grid; grid-template-columns: minmax(180px, 280px) minmax(0, 1fr); gap: 8px 28px; align-items: center; padding: 20px 24px; }
      .art { width: 100%; height: auto; max-height: 190px; }
      .art .grid { stroke: var(--c-bd); stroke-width: 1; }
      .art .guide { stroke: var(--c-gray-400); stroke-width: 2.4; stroke-dasharray: 2 7; stroke-linecap: round; fill: none; }
      .art .base { fill: var(--c-gray-700); }
      .art .goal { fill: var(--c-sf); stroke: var(--c-secondary); stroke-width: 2.6; }
      .art text { fill: var(--c-text2); font-size: 12px; font-weight: 700; }
      .art .q { fill: var(--c-secondary); font-size: 16px; }
      h2 { margin: 0 0 4px; font-size: 1.35rem; letter-spacing: -0.02em; color: var(--c-head); }
      .lead { margin: 0 0 10px; color: var(--c-text2); max-width: 58ch; }
      .cta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0 0 12px; }
      .steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 0 0 12px; padding: 0; list-style: none; counter-reset: step; }
      .steps li { counter-increment: step; display: grid; gap: 2px; font-size: 0.84rem; color: var(--c-mu); }
      .steps b { display: flex; align-items: center; gap: 6px; font-size: 0.9rem; color: var(--c-head); }
      .steps b::before { content: counter(step); display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--c-ok-soft); color: var(--c-accent); font-size: 0.75rem; }
      .scope { margin: 8px 0 0; }
      .retry { all: unset; cursor: pointer; font-weight: 700; color: var(--c-accent); text-decoration: underline; text-underline-offset: 2px; }
      .retry:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      @container (max-width: 760px) { .empty { grid-template-columns: minmax(0, 1fr); } .art { display: none; } .steps { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <section class="card empty" aria-labelledby="rd-empty" data-testid="empty-state">
      <svg class="art" viewBox="0 0 280 170" aria-hidden="true" focusable="false">
        <line class="grid" x1="28" y1="140" x2="268" y2="140" /><line class="grid" x1="28" y1="90" x2="268" y2="90" /><line class="grid" x1="28" y1="40" x2="268" y2="40" />
        <path class="guide" d="M40 48 C110 52 170 100 248 122" />
        <circle class="base" cx="40" cy="48" r="6" />
        <circle class="goal" cx="248" cy="122" r="11" />
        <text class="q" x="248" y="127" text-anchor="middle">?</text>
        <text x="40" y="34" text-anchor="middle">{{ year() ?? 'Hoy' }}</text>
        <text x="248" y="156" text-anchor="middle">Tu meta</text>
      </svg>

      <div>
        <h2 id="rd-empty">{{ title() }}</h2>
        <p class="lead" data-testid="empty-lead">{{ lead() }}</p>

        <div class="cta">
          @if (canManage()) {
            <button type="button" class="btn btn-primary" data-testid="create-plan" (click)="create.emit(year())">Crear mi plan</button>
          } @else {
            <p class="muted small" data-testid="no-manage">Pide a un administrador o analista de tu empresa que cree el plan.</p>
          }
          @if (noTrips()) { <a class="link" routerLink="/cargas" data-testid="to-uploads">Ir a cargar viajes</a> }
        </div>

        <ol class="steps" aria-label="Cómo funciona">
          @for (step of steps; track step.title) { <li><b>{{ step.title }}</b><span>{{ step.text }}</span></li> }
        </ol>

        @if (status() === 'error') {
          <p class="small muted" role="alert" data-testid="preview-error">No pudimos leer tu huella. <button type="button" class="retry" data-testid="preview-retry" (click)="retry.emit()">Reintentar</button></p>
        }
        <app-reduction-notes [notes]="notes()" ariaLabel="Calidad del dato" />
        @if (preview(); as p) { <p class="small muted scope" data-testid="scope">{{ p.methodology.scopeLabel }}.</p> }
      </div>
    </section>
  `,
})
export class ReductionEmptyComponent {
  readonly preview = input<BaselinePreview | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly canManage = input(false);
  /** Pide el asistente de creación con el año base propuesto. */
  readonly create = output<number | null>();
  readonly retry = output<void>();

  protected readonly steps = STEPS;
  protected readonly year = computed(() => this.preview()?.year ?? null);
  /** Sin viajes calculados no hay de dónde partir: se invita a cargarlos. */
  protected readonly noTrips = computed(() => {
    const p = this.preview();

    return this.status() === 'ready' && (!p || !p.baseline || p.baseline.trips === 0 || p.suggestedYear === null);
  });
  protected readonly title = computed(() => {
    const p = this.preview();

    if (this.status() !== 'ready' || !p?.baseline || this.noTrips()) return 'Aún no tienes un plan de reducción';

    return `Tu ${p.year} emitió ${formatDecimal(p.baseline.tCo2, p.baseline.tCo2 < 100 ? 1 : 0)} t CO₂`;
  });
  protected readonly lead = computed(() => {
    const p = this.preview();

    if (this.noTrips()) return 'Aún no hay viajes calculados para partir. Carga tus viajes y define hasta dónde quieres llegar.';

    const coverage = p?.baseline?.coveragePct;

    return `${this.status() === 'ready' && coverage !== null && coverage !== undefined ? `Eso es el ${formatDecimal(coverage, 1)} % de tus viajes calculados. ` : ''}Define hasta dónde quieres llegar y cómo.`;
  });
  protected readonly notes = computed(() => {
    const p = this.preview();

    return p?.baseline && this.status() === 'ready' && !this.noTrips() ? qualityNotes(p.baseline, p.baseline.pendingTrips, null) : [];
  });
}
