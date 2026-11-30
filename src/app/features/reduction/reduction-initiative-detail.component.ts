import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { Initiative, InitiativeDetail, InitiativeStatus, Lever } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { scopeText } from './reduction-initiative-form.model';
import {
  CONFIDENCE_OF_EVIDENCE,
  CONFLICT_TEXT,
  EVIDENCE_LONG,
  EVIDENCE_TEXT,
  INITIATIVE_STATUS_TEXT,
  NEXT_STATUSES,
  Permissions,
  declaredNote,
  datesText,
  ARCHIVED_PLAN_TEXT,
  isFinal,
  needsStartDate,
  leverName,
  shareOfBaseline,
  shareText,
  tonnesText,
  transitionBlock,
} from './reduction-initiatives.view';
import { REDUCTION_STYLES } from './reduction.styles';

export interface TransitionRequest {
  readonly initiative: Initiative;
  readonly status: InitiativeStatus;
  readonly note?: string;
}

/**
 * Detalle de una iniciativa: cifra esperada con su fórmula y entradas, qué tipo de evidencia es (calculada, supuesta o declarada), el aviso si quedó por
 * reestimar, lo observado en su alcance («no atribuido») y los pasos permitidos. Cancelar pide un motivo. Es un `<dialog>` modal nativo.
 * Presentacional: no llama al servidor, avisa con salidas.
 */
@Component({
  selector: 'app-initiative-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      dialog.detail { width: min(640px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100vh - 32px); padding: 0; overflow: hidden; }
      dialog.detail[open] { display: flex; flex-direction: column; }
      header { padding: 16px 20px 10px; border-bottom: 1px solid var(--c-bd); display: flex; align-items: flex-start; gap: 12px; }
      header div { flex: 1; min-width: 0; }
      header h2 { margin: 0; font-size: 1.15rem; color: var(--c-head); overflow-wrap: anywhere; }
      header h2:focus { outline: none; }
      header p { margin: 2px 0 0; font-size: 0.84rem; color: var(--c-mu); }
      .x { all: unset; box-sizing: border-box; display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 8px; cursor: pointer; color: var(--c-mu); }
      .x:hover { background: var(--c-s3); }
      .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
      .x svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      .body { display: flex; flex-direction: column; gap: 12px; padding: 14px 20px; overflow-y: auto; min-height: 0; }
      .big { margin: 0; font-size: 1.8rem; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .big small { font-size: 0.9rem; font-weight: 650; color: var(--c-mu); letter-spacing: 0; }
      .ev { display: inline-flex; align-items: center; width: fit-content; padding: 2px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 700; background: var(--c-s3); color: var(--c-text2); }
      .ev[data-kind='COMPUTED'] { background: var(--c-success-bg); color: var(--c-success); }
      .ev[data-kind='DECLARED'] { background: transparent; border: 1px dashed var(--c-warning); color: var(--c-warning); }
      h3 { margin: 0 0 4px; font-size: 0.82rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; color: var(--c-mu); }
      .formula { margin: 0; padding: 8px 10px; border-radius: 10px; background: var(--c-bg); border: 1px solid var(--c-bd); font: 0.82rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--c-text2); white-space: pre-wrap; overflow-wrap: anywhere; }
      .steps { margin: 4px 0 0; padding-left: 18px; font: 0.8rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--c-text2); }
      dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 14px; margin: 0; font-size: 0.86rem; }
      dt { color: var(--c-mu); }
      dd { margin: 0; font-weight: 650; color: var(--c-head); overflow-wrap: anywhere; }
      .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .why { margin: 0; font-size: 0.8rem; color: var(--c-mu); flex-basis: 100%; }
      textarea { min-height: 64px; }
      footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; padding: 12px 20px; background: var(--c-bg); border-top: 1px solid var(--c-bd); }
    `,
  ],
  template: `
    <dialog #dialog class="dialog detail" aria-labelledby="id-title" (close)="closed.emit()" data-testid="initiative-detail">
      <header>
        <div>
          <h2 id="id-title" tabindex="-1" #title data-testid="detail-title">{{ initiative().name }}</h2>
          <p>{{ leverLabel() }} · {{ statusText[initiative().status] }} · {{ dates() }}{{ initiative().ownerLabel ? ' · ' + initiative().ownerLabel : '' }}</p>
        </div>
        <button type="button" class="x" aria-label="Cerrar" data-testid="detail-close" (click)="close()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </header>

      <div class="body">
        @if (initiative().estimateStale && initiative().status !== 'CANCELLED') {
          <p class="note warn" data-testid="detail-stale"><span>Tu línea base cambió después de calcular esta cifra: está por reestimar y puede no ser la de hoy.</span>
            @if (canEdit()) { <button type="button" class="btn btn-secondary btn-sm" data-testid="reestimate" [disabled]="saving()" (click)="reestimate.emit(initiative())">Reestimar</button> }
          </p>
        }
        @if (error(); as e) { <p class="note warn" role="alert" data-testid="detail-error"><span>{{ conflict() ? conflictText : e }}</span></p> }

        @if (initiative().estimate; as e) {
          <section aria-label="Reducción esperada">
            <p class="big" data-testid="detail-kg">−{{ tonnes(e.deltaKg) }} <small>/año a efecto pleno{{ share(e.deltaKg) ? ' · ' + share(e.deltaKg) + ' de tu línea base' : '' }}</small></p>
            <p class="small muted" style="margin:2px 0 0">Esperada, no lograda. Calculada sobre la línea base {{ e.baselineVersion === null ? 'en vivo' : 'versión ' + e.baselineVersion }}.</p>
          </section>
          <section aria-label="Tipo de evidencia">
            <span class="ev" [attr.data-kind]="initiative().evidenceKind" data-testid="detail-evidence">{{ evidenceText[initiative().evidenceKind] }}</span>
            <p class="small" style="margin:4px 0 0">{{ evidenceLong[initiative().evidenceKind] }} {{ confidence[initiative().evidenceKind] }}</p>
          </section>
          <section aria-label="Cómo se calculó" data-testid="detail-formula">
            <h3>Cómo se calculó</h3>
            <p class="formula">{{ e.formulaText }}</p>
            @if (e.formulaSteps.length > 0) { <ol class="steps">@for (s of e.formulaSteps; track $index) { <li>{{ s }}</li> }</ol> }
          </section>
          @for (w of e.warnings; track w.code) { <p class="note warn"><span>{{ w.message }}</span></p> }
        } @else {
          <p class="note" data-testid="detail-noestimate"><span>Esta iniciativa no tiene una cifra de reducción: no suma al plan.</span></p>
        }

        @if (declared(); as d) { <p class="note" data-testid="detail-declared"><span>{{ d }}</span></p> }

        <section aria-label="Datos de la iniciativa">
          <h3>Datos</h3>
          <dl>
            <dt>Alcance</dt><dd>{{ scope() }}</dd>
            @for (row of inputRows(); track row.key) { <dt>{{ row.label }}</dt><dd>{{ row.value }}</dd> }
            @if (initiative().rampMonths > 0) { <dt>Rampa</dt><dd>{{ initiative().rampMonths }} meses hasta el efecto pleno</dd> }
            @if (initiative().description) { <dt>Descripción</dt><dd>{{ initiative().description }}</dd> }
          </dl>
        </section>

        @if (detail(); as d) {
          <section aria-label="Observado en el alcance" data-testid="detail-observed">
            <h3>Observado en su alcance</h3>
            <p class="small" style="margin:0">{{ d.observedScopeDeltaKg === null ? 'Aún no hay cifra observada.' : tonnes(d.observedScopeDeltaKg) + ' de cambio en el alcance.' }} {{ d.observedNote }}</p>
          </section>
        }

        @if (nextStatuses().length > 0 && canManage()) {
          <section aria-label="Cambiar el estado">
            <h3>Cambiar el estado</h3>
            <div class="actions" data-testid="detail-transitions">
              @for (s of nextStatuses(); track s) {
                @if (s !== 'CANCELLED') {
                  <button type="button" class="btn btn-primary btn-sm" [attr.data-testid]="'to-' + s" [disabled]="saving() || !!block(s)" [attr.aria-describedby]="block(s) || needsDate(s) ? 'why-' + s : null" (click)="move.emit({ initiative: initiative(), status: s })">Pasar a «{{ statusText[s] }}»</button>
                  @if (block(s); as why) { <p class="why" [id]="'why-' + s" data-testid="why">{{ why }}</p> }
                  @else if (needsDate(s)) { <p class="why" [id]="'why-' + s" data-testid="why-date">Al confirmar te pedimos la fecha de inicio.</p> }
                }
              }
              @if (nextStatuses().includes('CANCELLED')) {
                <button type="button" class="btn btn-danger-soft btn-sm" data-testid="to-CANCELLED" [attr.aria-expanded]="cancelling()" (click)="cancelling.set(!cancelling())">Cancelar iniciativa</button>
              }
            </div>
            @if (cancelling()) {
              <div class="field" style="margin-top:8px" data-testid="cancel-box">
                <label for="id-reason">¿Por qué la cancelas?</label>
                <textarea id="id-reason" class="input" data-testid="cancel-reason" [value]="reason()" [attr.aria-invalid]="reasonError() ? 'true' : null" (input)="reason.set($any($event.target).value)"></textarea>
                @if (reasonError()) { <span class="field-error" role="alert">Cuéntanos el motivo en pocas palabras (mínimo 3 letras).</span> }
                <div class="actions"><button type="button" class="btn btn-danger btn-sm" data-testid="confirm-cancel" [disabled]="saving()" (click)="confirmCancel()">Confirmar cancelación</button></div>
              </div>
            }
          </section>
        } @else if (!canManage()) {
          <p class="small muted" data-testid="detail-readonly">{{ readOnlyReason() ?? 'Solo puedes ver esta iniciativa.' }}{{ archived() ? '' : ' Pide a quien gestione el plan que la cambie.' }}</p>
        }
      </div>

      <footer>
        @if (canEdit() && !final()) { <button type="button" class="btn btn-secondary" data-testid="detail-edit" (click)="edit.emit(initiative())">Editar</button> }
        <button type="button" class="btn btn-ghost" (click)="close()">Cerrar</button>
      </footer>
    </dialog>
  `,
})
export class InitiativeDetailComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  readonly initiative = input.required<Initiative>();
  /** Detalle completo (con lo observado) cuando ya llegó; mientras tanto se ve lo de la lista. */
  readonly detail = input<InitiativeDetail | null>(null);
  readonly levers = input<readonly Lever[]>([]);
  readonly baselineKg = input<number | null>(null);
  readonly perms = input.required<Permissions>();
  /** Se puede editar (rol y plan no archivado). */
  readonly canEdit = input(false);
  /** Por qué no se puede cambiar (plan archivado o rol de solo lectura), dicho en la pantalla. */
  readonly readOnlyReason = input<string | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly conflict = input(false);

  readonly closed = output<void>();
  readonly edit = output<Initiative>();
  readonly move = output<TransitionRequest>();
  readonly reestimate = output<Initiative>();

  protected readonly statusText = INITIATIVE_STATUS_TEXT;
  protected readonly evidenceText = EVIDENCE_TEXT;
  protected readonly evidenceLong = EVIDENCE_LONG;
  protected readonly confidence = CONFIDENCE_OF_EVIDENCE;
  protected readonly conflictText = CONFLICT_TEXT;
  protected readonly cancelling = signal(false);
  protected readonly reason = signal('');
  protected readonly reasonError = signal(false);

  protected readonly archived = computed(() => this.readOnlyReason() === ARCHIVED_PLAN_TEXT);
  protected readonly canManage = computed(() => this.perms().canManage);
  protected readonly nextStatuses = computed(() => NEXT_STATUSES[this.initiative().status]);
  protected readonly final = computed(() => isFinal(this.initiative().status));
  protected readonly lever = computed(() => this.levers().find((l) => l.code === this.initiative().leverCode) ?? null);
  protected readonly leverLabel = computed(() => leverName(this.levers(), this.initiative().leverCode));
  protected readonly dates = computed(() => datesText(this.initiative()));
  protected readonly scope = computed(() => scopeText(this.initiative().scopeFilter));
  protected readonly declared = computed(() => declaredNote(this.initiative(), this.perms()));
  protected readonly inputRows = computed(() => {
    const fields = this.lever()?.inputFields ?? [];
    const inputs = this.initiative().inputs;

    return Object.keys(inputs).map((key) => {
      const field = fields.find((f) => f.key === key);
      const raw = inputs[key];
      const n = typeof raw === 'number' ? raw : Number(raw);
      const shown = field && field.type !== 'text' && field.type !== 'fuel_code' && Number.isFinite(n) ? formatDecimal(n, 4) : String(raw);

      return { key, label: field?.label ?? key, value: field?.unit ? `${shown} ${field.unit}` : shown };
    });
  });

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      this.title().nativeElement.focus();
    });
  }

  protected tonnes = (kg: number): string => tonnesText(kg);
  protected share = (kg: number): string => shareText(shareOfBaseline(kg, this.baselineKg()));
  protected needsDate = (status: InitiativeStatus): boolean => needsStartDate(this.initiative(), status);
  protected block = (status: InitiativeStatus): string | null => transitionBlock(this.initiative(), status, this.perms());

  protected confirmCancel(): void {
    const note = this.reason().trim();

    this.reasonError.set(note.length < 3);
    if (note.length >= 3) this.move.emit({ initiative: this.initiative(), status: 'CANCELLED', note });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
