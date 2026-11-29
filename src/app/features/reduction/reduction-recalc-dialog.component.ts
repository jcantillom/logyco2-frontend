import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { BaselineDrift, BaselineRecalculation, RecalculationReason } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { NOTE_MAX, NOTE_MIN, RECALCULATION_REASONS, noteProblem } from './reduction-tracking.view';
import { REDUCTION_STYLES } from './reduction.styles';
import { signedPct } from './reduction.view';

/**
 * Diálogo para recalcular la línea base: el motivo (uno de cuatro) y una nota de 10 a 2000 letras que queda auditada. Muestra la deriva que lo motiva y avisa que se crea
 * una versión nueva sin borrar la anterior. Presentacional: no llama al servidor; el contenedor recibe `submitted`, guarda y lo cierra al aceptar el servidor.
 * Un error (p. ej. otra persona cambió el plan) se muestra dentro y deja el diálogo abierto con lo escrito. `<dialog>` modal nativo.
 */
@Component({
  selector: 'app-recalc-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      dialog.recalc { width: min(560px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100vh - 32px); padding: 0; overflow: hidden; }
      dialog.recalc[open] { display: flex; flex-direction: column; }
      header { padding: 16px 20px 10px; border-bottom: 1px solid var(--c-bd); }
      header h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      header h2:focus { outline: none; }
      header p { margin: 2px 0 0; font-size: 0.84rem; color: var(--c-mu); }
      form { display: flex; flex-direction: column; gap: 10px; padding: 14px 20px; min-height: 0; overflow-y: auto; }
      fieldset { display: grid; gap: 6px; margin: 0; padding: 0; border: 0; }
      legend { padding: 0; margin-bottom: 4px; font-size: 0.86rem; font-weight: 700; color: var(--c-head); }
      .opt { display: flex; align-items: flex-start; gap: 8px; padding: 6px 10px; border: 1px solid var(--c-bd); border-radius: 10px; cursor: pointer; }
      .opt:has(input:checked) { border-color: var(--c-primary); background: var(--c-primary-100); }
      .opt:has(input:focus-visible) { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .opt b { display: block; font-size: 0.86rem; color: var(--c-head); }
      .opt small { color: var(--c-mu); font-size: 0.78rem; }
      textarea { min-height: 84px; resize: vertical; }
      .count { font-size: 0.78rem; color: var(--c-mu); text-align: right; }
      footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; padding: 12px 20px; background: var(--c-bg); border-top: 1px solid var(--c-bd); }
    `,
  ],
  template: `
    <dialog #dialog class="dialog recalc" aria-labelledby="rc-title" (close)="closed.emit()" data-testid="recalc-dialog">
      <header>
        <h2 id="rc-title" tabindex="-1" #title>Recalcular la línea base</h2>
        <p>{{ driftText() }}</p>
      </header>
      <form (submit)="submit($event)" novalidate>
        @if (error()) { <p class="note warn" role="alert" data-testid="recalc-error"><span>{{ error() }}</span></p> }
        <p class="note" data-testid="recalc-warning"><span>Se crea una versión nueva de la línea base; la anterior queda guardada. Tus iniciativas deberán reestimarse.</span></p>
        <fieldset>
          <legend>Motivo</legend>
          @for (r of reasons; track r.code) {
            <label class="opt"><input type="radio" name="reason" [value]="r.code" [checked]="reason() === r.code" [attr.data-testid]="'reason-' + r.code" (change)="reason.set(r.code)" /><span><b>{{ r.label }}</b><small>{{ r.help }}</small></span></label>
          }
        </fieldset>
        <div class="field">
          <label for="rc-note">Cuéntalo en pocas palabras</label>
          <textarea id="rc-note" class="input" data-testid="recalc-note" [value]="note()" [attr.aria-invalid]="problem() && touched() ? 'true' : null" [attr.aria-describedby]="'rc-hint'" (input)="note.set($any($event.target).value)"></textarea>
          <span id="rc-hint" class="count">{{ length() }} / {{ max }} · mínimo {{ min }}</span>
          @if (touched() && problem()) { <span class="field-error" role="alert" data-testid="recalc-note-error">{{ problem() === 'short' ? 'Escribe al menos ' + min + ' letras para dejar constancia del motivo.' : 'La nota es muy larga: usa máximo ' + max + ' letras.' }}</span> }
        </div>
        <footer>
          <button type="button" class="btn btn-ghost" data-testid="recalc-cancel" (click)="close()">Cancelar</button>
          <button type="submit" class="btn btn-primary" data-testid="recalc-submit" [disabled]="saving()">Recalcular</button>
        </footer>
      </form>
    </dialog>
  `,
})
export class RecalcDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  readonly drift = input<BaselineDrift | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);

  readonly submitted = output<BaselineRecalculation>();
  readonly closed = output<void>();

  protected readonly reasons = RECALCULATION_REASONS;
  protected readonly min = NOTE_MIN;
  protected readonly max = NOTE_MAX;
  protected readonly reason = signal<RecalculationReason>('STRUCTURAL');
  protected readonly note = signal('');
  protected readonly touched = signal(false);
  protected readonly length = computed(() => this.note().trim().length);
  protected readonly problem = computed(() => noteProblem(this.note()));
  protected readonly driftText = computed(() => {
    const d = this.drift();

    return d ? `Hoy tus viajes dan ${formatDecimal(d.liveKg / 1000, 0)} t CO₂ y la línea base v${d.baselineVersion} tiene ${formatDecimal(d.frozenKg / 1000, 0)} t CO₂ (${signedPct(d.driftPct)}).` : 'Congela una versión nueva con los datos de hoy.';
  });

  constructor() {
    afterNextRender(() => {
      // El motivo sugerido por el servidor llega ya elegido; si no hay, queda el primero.
      const suggested = this.drift()?.suggestedReason;

      if (suggested) this.reason.set(suggested);
      this.dialog().nativeElement.showModal();
      this.title().nativeElement.focus();
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.touched.set(true);

    if (this.problem() === null && !this.saving()) this.submitted.emit({ reason: this.reason(), note: this.note().trim() });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
