import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { Initiative } from '../../domain/models/reduction';
import { startDateProblem } from './reduction-initiatives.view';
import { REDUCTION_STYLES } from './reduction.styles';

/**
 * «Poner en marcha»: pide la fecha de inicio que el servidor exige para pasar una iniciativa a «En marcha» (si no la tenía) y, al confirmar, la guarda y pasa el estado.
 * La fecha nace en hoy (día de Colombia) o en la ya guardada, y se valida con las mismas reglas del calendario del servidor (fin, fin del efecto y rampa). Si la medida es una
 * cifra declarada sin aceptar, avisa que al ponerla en marcha se acepta. Presentacional: no llama al servidor; el contenedor recibe `confirmed` y cierra el diálogo cuando
 * el servidor acepta; un error (p. ej. la fecha quedó guardada pero el paso falló, o otra persona cambió la iniciativa) se muestra dentro y deja el diálogo abierto.
 * `<dialog>` modal nativo; el foco entra en el título y, al cerrar, el navegador lo devuelve a quien lo abrió.
 */
@Component({
  selector: 'app-initiative-start-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      dialog.start { width: min(460px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100vh - 32px); padding: 0; overflow: hidden; }
      dialog.start[open] { display: flex; flex-direction: column; }
      header { padding: 16px 20px 10px; border-bottom: 1px solid var(--c-bd); }
      header h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      header h2:focus { outline: none; }
      header p { margin: 2px 0 0; font-size: 0.84rem; color: var(--c-mu); overflow-wrap: anywhere; }
      form { display: flex; flex-direction: column; gap: 10px; padding: 14px 20px; min-height: 0; overflow-y: auto; }
      .field input { max-width: 220px; }
      footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; padding: 12px 20px; background: var(--c-bg); border-top: 1px solid var(--c-bd); }
    `,
  ],
  template: `
    <dialog #dialog class="dialog start" aria-labelledby="sd-title" (close)="closed.emit()" data-testid="start-dialog">
      <header>
        <h2 id="sd-title" tabindex="-1" #title>Poner en marcha</h2>
        <p data-testid="start-name">{{ initiative().name }}</p>
      </header>
      <form (submit)="submit($event)" novalidate>
        @if (error()) { <p class="note warn" role="alert" data-testid="start-error"><span>{{ error() }}</span></p> }
        <p class="small" style="margin:0" data-testid="start-help">La reducción empieza a contar desde esta fecha.</p>
        @if (accepts()) { <p class="note" data-testid="start-accepts"><span>Esta cifra es declarada: al ponerla en marcha la aceptas y pasa a sumar al plan.</span></p> }
        <div class="field">
          <label for="sd-date">Fecha de inicio</label>
          <input id="sd-date" class="input" type="date" data-testid="start-date" [value]="date()" [attr.aria-invalid]="shown() ? 'true' : null" [attr.aria-describedby]="shown() ? 'sd-err' : null" (input)="date.set($any($event.target).value)" />
          @if (shown(); as why) { <span class="field-error" id="sd-err" role="alert" data-testid="start-date-error">{{ why }}</span> }
        </div>
        <footer>
          <button type="button" class="btn btn-ghost" data-testid="start-cancel" [disabled]="saving()" (click)="close()">Cancelar</button>
          <button type="submit" class="btn btn-primary" data-testid="start-confirm" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Poner en marcha' }}</button>
        </footer>
      </form>
    </dialog>
  `,
})
export class InitiativeStartDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  readonly initiative = input.required<Initiative>();
  /** Hoy en Colombia (`AAAA-MM-DD`): la fecha con que nace el campo si la iniciativa aún no tiene una guardada. */
  readonly today = input.required<string>();
  /** Poner en marcha esta medida declarada la acepta (quien llega aquí ya tiene el permiso). */
  readonly accepts = input(false);
  readonly saving = input(false);
  readonly error = input<string | null>(null);

  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly touched = signal(false);
  protected readonly date = signal('');
  protected readonly problem = computed(() => startDateProblem(this.initiative(), this.date()));
  /** Se avisa de entrada si la fecha de hoy ya choca con las demás fechas; el «falta la fecha» solo tras intentar confirmar. */
  protected readonly shown = computed(() => (this.problem() && (this.touched() || this.date() !== '') ? this.problem() : null));

  constructor() {
    afterNextRender(() => {
      this.date.set(this.initiative().startDate ?? this.today());
      this.dialog().nativeElement.showModal();
      this.title().nativeElement.focus();
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.touched.set(true);

    if (this.problem() === null && !this.saving()) this.confirmed.emit(this.date());
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
