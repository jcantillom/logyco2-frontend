import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { Initiative, Lever, ScopeFilter } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import {
  BaseForForm,
  FieldControl,
  FormFields,
  NAME_MAX,
  controlsFor,
  draftFrom,
  emptyFields,
  emptyScope,
  estimateRequestFor,
  fieldsOf,
  initialValues,
  referenceHint,
  scopeBaselineKg,
  toggleCode,
  validateField,
  validateFields,
} from './reduction-initiative-form.model';
import {
  CONFIDENCE_OF_EVIDENCE,
  CONFLICT_TEXT,
  EVIDENCE_LONG,
  EVIDENCE_TEXT,
  declaredNote,
  efficiencyBlind,
  groupLevers,
  isDeclareOnly,
  isVersionConflict,
  leverOf,
  shareOfBaseline,
  shareText,
  tonnesText,
} from './reduction-initiatives.view';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';

/** Espera tras el último cambio antes de pedir la estimación: no se pregunta al servidor en cada tecla. */
export const ESTIMATE_DEBOUNCE_MS = 350;

/**
 * Crear o editar una iniciativa. Los campos de las entradas se generan del `input_schema` de la palanca (tipo, mínimos, unidad, ayuda, valor por defecto);
 * la estimación de la derecha la calcula el servidor en seco (`previewEstimate`, con espera de {@link ESTIMATE_DEBOUNCE_MS} ms; la última petición gana) y
 * el cliente nunca calcula una reducción. Es un `<dialog>` modal nativo: el foco queda dentro, Esc cierra (pide confirmar si hay cambios) y el foco vuelve a quien lo abrió.
 */
@Component({
  selector: 'app-initiative-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      dialog.form { width: min(940px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100vh - 32px); display: flex; flex-direction: column; padding: 0; overflow: hidden; }
      dialog.form[open] { display: flex; }
      header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--c-bd); }
      header h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      header h2:focus { outline: none; }
      .x { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; cursor: pointer; color: var(--c-mu); }
      .x:hover { background: var(--c-s3); }
      .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
      .x svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      .cols { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); flex: 1 1 auto; min-height: 0; overflow: hidden; }
      .left { display: flex; flex-direction: column; gap: 12px; padding: 16px 20px; overflow-y: auto; min-height: 0; }
      .right { display: flex; flex-direction: column; gap: 10px; padding: 16px 20px; overflow-y: auto; min-height: 0; background: var(--c-bg); border-left: 1px solid var(--c-bd); }
      .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
      legend { padding: 0; font-weight: 650; font-size: 0.9rem; color: var(--c-head); }
      .unit { display: flex; align-items: center; gap: 8px; }
      .unit .suffix { flex: none; font-size: 0.85rem; color: var(--c-mu); min-width: 2.2em; }
      .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
      .chip { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 28px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--c-bd); background: var(--c-sf); font-size: 0.82rem; font-weight: 600; color: var(--c-text2); cursor: pointer; }
      .chip[aria-pressed='true'] { background: var(--c-ok-soft); color: var(--c-accent); border-color: var(--c-primary); }
      .chip:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      details summary { cursor: pointer; font-weight: 650; font-size: 0.9rem; color: var(--c-head); }
      details summary:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      details .row2 { margin-top: 8px; }
      .adopt { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 10px; border-radius: 10px; background: var(--c-info-bg); font-size: 0.84rem; }
      .est { display: flex; flex-direction: column; gap: 10px; }
      .est[aria-busy='true'] > * { opacity: 0.55; }
      .big { margin: 0; font-size: 1.9rem; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .big small { font-size: 0.9rem; font-weight: 650; color: var(--c-mu); letter-spacing: 0; }
      .formula { margin: 0; padding: 8px 10px; border-radius: 10px; background: var(--c-sf); border: 1px solid var(--c-bd); font: 0.82rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--c-text2); white-space: pre-wrap; overflow-wrap: anywhere; }
      .steps { margin: 4px 0 0; padding-left: 18px; font: 0.8rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--c-text2); }
      .ev { display: inline-flex; align-items: center; gap: 6px; width: fit-content; padding: 2px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 700; background: var(--c-s3); color: var(--c-text2); }
      .ev[data-kind='COMPUTED'] { background: var(--c-success-bg); color: var(--c-success); }
      .ev[data-kind='DECLARED'] { background: transparent; border: 1px dashed var(--c-warning); color: var(--c-warning); }
      .facts { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; font-size: 0.84rem; }
      .facts dt { color: var(--c-mu); }
      .facts dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; color: var(--c-head); }
      footer { display: flex; align-items: center; justify-content: flex-end; gap: 10px; padding: 12px 20px; background: var(--c-bg); border-top: 1px solid var(--c-bd); }
      footer .err { margin-right: auto; font-size: 0.86rem; font-weight: 600; color: var(--c-danger); }
      @media (max-width: 760px) { .cols { grid-template-columns: 1fr; overflow-y: auto; } .left, .right { overflow: visible; } .right { border-left: 0; border-top: 1px solid var(--c-bd); } }
    `,
  ],
  template: `
    <dialog #dialog class="dialog form" aria-labelledby="if-title" (cancel)="onCancel($event)" (close)="closed.emit()" data-testid="initiative-form">
      <header>
        <h2 id="if-title" tabindex="-1" #title>{{ editing() ? 'Editar iniciativa' : 'Nueva iniciativa' }}</h2>
        <button type="button" class="x" aria-label="Cerrar" data-testid="form-close" (click)="requestClose()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </header>

      <form class="cols" novalidate (submit)="submit($event)" (input)="dirty.set(true)">
        <div class="left">
          <div class="field">
            <label for="if-lever">Palanca</label>
            <select id="if-lever" class="input" [disabled]="editing()" [attr.aria-invalid]="shown('lever') ? 'true' : null" data-testid="lever-select" (change)="pickLever($any($event.target).value)">
              <option value="" [selected]="!chosen()" disabled>Elige una palanca</option>
              @for (group of groups(); track group.category) {
                <optgroup [label]="group.label">
                  @for (l of group.levers; track l.code) { <option [value]="l.code" [selected]="l.code === chosen()">{{ l.name }}{{ declareOnly(l) ? ' · sin cálculo aún' : '' }}</option> }
                </optgroup>
              }
            </select>
            @if (shown('lever')) { <span class="field-error" role="alert">Elige la medida que vas a aplicar.</span> }
            @if (lever(); as l) {
              @if (l.description) { <span class="hint">{{ l.description }}</span> }
              @if (onlyDeclared()) {
                <p class="note" data-testid="declare-only"><span>Esta palanca aún no se calcula con tus datos. Puedes registrarla como idea: no suma al plan ni muestra una cifra.</span></p>
              }
            }
          </div>

          <div class="field">
            <label for="if-name">Nombre</label>
            <input id="if-name" class="input" type="text" [maxLength]="nameMax" autocomplete="off" [value]="fields().name" [attr.aria-invalid]="shown('name') && fieldErrors()['name'] ? 'true' : null" aria-describedby="if-name-err" data-testid="field-name" (input)="setField('name', $any($event.target).value)" (blur)="touch('name')" />
            @if (shown('name') && fieldErrors()['name']; as e) { <span class="field-error" id="if-name-err" role="alert">{{ e }}</span> }
          </div>

          @if (controls().length > 0) {
            <fieldset class="field" data-testid="inputs">
              <legend>Tus supuestos</legend>
              @if (hint(); as h) {
                <div class="adopt" data-testid="reference-hint">
                  <span>{{ h.text }}</span>
                  <button type="button" class="btn btn-secondary btn-sm" data-testid="adopt-reference" (click)="adopt()">Usar {{ fmt(h.value) }} %</button>
                </div>
                @if (h.reference.caveats || h.reference.scopeText) { <span class="hint">{{ h.reference.scopeText }}{{ h.reference.scopeText && h.reference.caveats ? ' · ' : '' }}{{ h.reference.caveats }}</span> }
              }
              @for (c of controls(); track c.key) {
                <div class="field">
                  <label [for]="'in-' + c.key">{{ c.label }}{{ c.required ? '' : ' (opcional)' }}</label>
                  @switch (c.kind) {
                    @case ('fuel') {
                      @if (base()?.byFuel?.length) {
                        <select [id]="'in-' + c.key" class="input" [attr.data-testid]="'in-' + c.key" (change)="setValue(c.key, $any($event.target).value)">
                          <option value="" [selected]="!values()[c.key]">Elige un combustible</option>
                          @for (f of base()!.byFuel; track f.fuelCode) { <option [value]="f.fuelCode" [selected]="values()[c.key] === f.fuelCode">{{ f.name }}</option> }
                        </select>
                      } @else {
                        <input [id]="'in-' + c.key" class="input" type="text" [value]="values()[c.key]" [attr.data-testid]="'in-' + c.key" (input)="setValue(c.key, $any($event.target).value)" />
                      }
                    }
                    @case ('text') {
                      <textarea [id]="'in-' + c.key" class="input" rows="3" [value]="values()[c.key]" [attr.aria-invalid]="invalid(c) ? 'true' : null" [attr.aria-describedby]="'in-' + c.key + '-msg'" [attr.data-testid]="'in-' + c.key" (input)="setValue(c.key, $any($event.target).value)" (blur)="touch(c.key)"></textarea>
                    }
                    @default {
                      <div class="unit">
                        <input [id]="'in-' + c.key" class="input" type="text" inputmode="decimal" autocomplete="off" [value]="values()[c.key]" [attr.aria-invalid]="invalid(c) ? 'true' : null" [attr.aria-describedby]="'in-' + c.key + '-msg'" [attr.data-testid]="'in-' + c.key" (input)="setValue(c.key, $any($event.target).value)" (blur)="touch(c.key)" />
                        @if (c.unit) { <span class="suffix">{{ c.unit }}</span> }
                      </div>
                    }
                  }
                  <span class="hint" [id]="'in-' + c.key + '-msg'">
                    @if (invalid(c); as e) { <span class="field-error" role="alert">{{ e }}</span> } @else if (c.help) { {{ c.help }} }
                  </span>
                </div>
              }
            </fieldset>
          }

          @if (base(); as b) {
            <fieldset class="field" data-testid="scope">
              <legend>Alcance <span class="hint">(si no eliges nada, toda tu operación)</span></legend>
              <div class="chips">
                @for (f of b.byFuel; track f.fuelCode) { <button type="button" class="chip" [attr.aria-pressed]="scope().fuelCodes.includes(f.fuelCode)" [attr.data-testid]="'scope-fuel-' + f.fuelCode" (click)="toggleFuel(f.fuelCode)">{{ f.name }}</button> }
                @for (c of configs(); track c.configurationCode) { <button type="button" class="chip" [attr.aria-pressed]="scope().configurationCodes.includes(c.configurationCode!)" (click)="toggleConfig(c.configurationCode!)">{{ c.name }}</button> }
              </div>
              <span class="hint" data-testid="scope-kg" aria-live="polite">{{ scopeLine() }}</span>
            </fieldset>
          }

          <div class="row2">
            <div class="field"><label for="if-owner">Responsable</label><input id="if-owner" class="input" type="text" autocomplete="off" [value]="fields().ownerLabel" data-testid="field-owner" (input)="setField('ownerLabel', $any($event.target).value)" /></div>
            <div class="field"><label for="if-ramp">Meses hasta el efecto pleno</label><input id="if-ramp" class="input" type="text" inputmode="numeric" [value]="fields().rampMonths" [attr.aria-invalid]="shown('rampMonths') && fieldErrors()['rampMonths'] ? 'true' : null" data-testid="field-ramp" (input)="setField('rampMonths', $any($event.target).value)" (blur)="touch('rampMonths')" />
              @if (shown('rampMonths') && fieldErrors()['rampMonths']; as e) { <span class="field-error" role="alert">{{ e }}</span> }
            </div>
            <div class="field"><label for="if-start">Inicio</label><input id="if-start" class="input" type="date" [value]="fields().startDate" data-testid="field-start" (input)="setField('startDate', $any($event.target).value)" /></div>
            <div class="field"><label for="if-end">Fin</label><input id="if-end" class="input" type="date" [value]="fields().endDate" [attr.aria-invalid]="shown('endDate') && fieldErrors()['endDate'] ? 'true' : null" data-testid="field-end" (input)="setField('endDate', $any($event.target).value)" (blur)="touch('endDate')" />
              @if (shown('endDate') && fieldErrors()['endDate']; as e) { <span class="field-error" role="alert">{{ e }}</span> }
            </div>
          </div>

          <details data-testid="costs">
            <summary>Costos (opcional)</summary>
            <div class="row2">
              <div class="field"><label for="if-capex">Inversión (COP)</label><input id="if-capex" class="input" type="text" inputmode="decimal" [value]="fields().capexCop" data-testid="field-capex" (input)="setField('capexCop', $any($event.target).value)" /></div>
              <div class="field"><label for="if-opex">Costo anual (COP)</label><input id="if-opex" class="input" type="text" inputmode="decimal" [value]="fields().opexAnnualCop" (input)="setField('opexAnnualCop', $any($event.target).value)" /></div>
              <div class="field"><label for="if-life">Vida útil (años)</label><input id="if-life" class="input" type="text" inputmode="decimal" [value]="fields().usefulLifeYears" (input)="setField('usefulLifeYears', $any($event.target).value)" /></div>
              <div class="field"><label for="if-price">Tu precio del combustible (COP)</label><input id="if-price" class="input" type="text" inputmode="decimal" [value]="fields().priceOverrideCop" (input)="setField('priceOverrideCop', $any($event.target).value)" /></div>
            </div>
          </details>
        </div>

        <aside class="right" aria-label="Estimación de la reducción" data-testid="estimate-panel">
          <h3 class="small muted" style="margin:0">Reducción esperada</h3>
          <div class="est" aria-live="polite" [attr.aria-busy]="busy()">
            @if (!lever()) {
              <p class="muted small" data-testid="estimate-idle">Elige una palanca y completa tus supuestos: el cálculo aparece aquí.</p>
            } @else if (onlyDeclared()) {
              <p class="muted small" data-testid="estimate-undeclared">Sin cifra: esta palanca no se calcula todavía.</p>
            } @else if (facade.estimate.data(); as e) {
              <p class="big" data-testid="estimate-kg">−{{ tonnes(e.deltaKg) }} <small>/año a efecto pleno</small></p>
              @if (pct(e.deltaKg); as p) { <p class="small muted" style="margin:0" data-testid="estimate-share">{{ p }} de tu línea base · {{ e.vehicles }} {{ e.vehicles === 1 ? 'vehículo' : 'vehículos' }} en el alcance</p> }
              <span class="ev" [attr.data-kind]="e.evidenceKind" data-testid="estimate-evidence">{{ evidenceText[e.evidenceKind] }}</span>
              <p class="small" style="margin:0" data-testid="estimate-confidence">{{ evidenceLong[e.evidenceKind] }} {{ confidence[e.evidenceKind] }}</p>
              <div data-testid="estimate-formula">
                <p class="formula">{{ e.formulaText }}</p>
                @if (e.formulaSteps.length > 0) { <ol class="steps">@for (s of e.formulaSteps; track $index) { <li>{{ s }}</li> }</ol> }
              </div>
              <dl class="facts">
                <dt>Línea base usada</dt><dd>{{ e.baselineVersion === null ? 'en vivo (borrador)' : 'versión ' + e.baselineVersion }}</dd>
                <dt>Alcance</dt><dd>{{ tonnes(e.scopeBaselineKg) }}</dd>
                @if (e.deltaVolume !== null) { <dt>Volumen evitado</dt><dd>{{ fmt(e.deltaVolume) }} <span class="muted">(gal o m³ según el combustible)</span></dd> }
              </dl>
              @for (w of e.warnings; track w.code) { <p class="note warn" data-testid="estimate-warning"><span>{{ w.message }}</span></p> }
              <p class="small muted" style="margin:0">Es una reducción esperada, no lograda. La cifra real se mide en Seguimiento.</p>
            } @else if (facade.estimate.status() === 'loading' || pending()) {
              <span class="skeleton" style="height:96px;border-radius:12px" role="status" aria-busy="true" data-testid="estimate-loading"><span class="sr-only">Calculando…</span></span>
            } @else if (facade.estimate.status() === 'error') {
              <p class="note warn" role="alert" data-testid="estimate-error"><span>{{ facade.estimate.error()?.message }}</span></p>
            } @else {
              <p class="muted small" data-testid="estimate-idle">Completa los datos que faltan para ver el cálculo.</p>
            }
            @if (blind()) { <p class="note warn" data-testid="blind-note"><span>Tu rendimiento es de referencia en casi todos tus viajes: esta medida no se vería en el seguimiento hasta que haya rendimiento declarado o medido.</span></p> }
            @if (declaredLine(); as d) { <p class="note" data-testid="declared-note"><span>{{ d }}</span></p> }
          </div>
        </aside>
      </form>

      <footer>
        @if (message(); as m) { <span class="err" role="alert" data-testid="form-error">{{ m }}</span> }
        <button type="button" class="btn btn-ghost" data-testid="form-cancel" (click)="requestClose()">Cancelar</button>
        <button type="button" class="btn btn-primary" data-testid="form-submit" [disabled]="facade.saving()" (click)="submit($event)">{{ facade.saving() ? 'Guardando…' : editing() ? 'Guardar cambios' : 'Crear iniciativa' }}</button>
      </footer>
    </dialog>
  `,
})
export class InitiativeFormComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  private readonly confirm = inject(ConfirmService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  /** Iniciativa que se edita; sin ella, se crea una nueva. */
  readonly initiative = input<Initiative | null>(null);
  /** Palanca preseleccionada al crear (p. ej. desde el catálogo del estado vacío). */
  readonly leverCode = input<string | null>(null);
  readonly levers = input.required<readonly Lever[]>();
  readonly base = input<BaseForForm | null>(null);
  readonly baselineKg = input<number | null>(null);
  /** % de consumo de referencia de la línea base (para avisar que una medida de eficiencia no se vería). */
  readonly referencePct = input<number | null>(null);
  readonly closed = output<void>();

  protected readonly nameMax = NAME_MAX;
  protected readonly evidenceText = EVIDENCE_TEXT;
  protected readonly evidenceLong = EVIDENCE_LONG;
  protected readonly confidence = CONFIDENCE_OF_EVIDENCE;
  protected readonly editing = computed(() => this.initiative() !== null);
  protected readonly groups = computed(() => groupLevers(this.levers()));
  protected readonly chosen = signal('');
  protected readonly lever = computed(() => leverOf(this.levers(), this.chosen()));
  protected readonly controls = computed<FieldControl[]>(() => controlsFor(this.lever()));
  protected readonly onlyDeclared = computed(() => isDeclareOnly(this.lever()) && this.controls().length === 0);
  protected readonly hint = computed(() => referenceHint(this.lever()));
  protected readonly blind = computed(() => efficiencyBlind(this.lever(), this.referencePct()));
  protected readonly configs = computed(() => (this.base()?.byConfiguration ?? []).filter((c) => c.configurationCode));

  protected readonly values = signal<Record<string, string>>({});
  protected readonly fields = signal<FormFields>(emptyFields());
  protected readonly scope = signal<ScopeFilter>(emptyScope());
  protected readonly adoptedId = signal<string | null>(null);
  protected readonly dirty = signal(false);
  protected readonly attempted = signal(false);
  protected readonly touched = signal<ReadonlySet<string>>(new Set());
  /** Hay un cambio sin enviar al servidor (espera de {@link ESTIMATE_DEBOUNCE_MS}). */
  protected readonly pending = signal(false);
  private readonly submitting = signal(false);

  protected readonly fieldErrors = computed(() => validateFields(this.fields()));
  protected readonly priceOverride = computed(() => {
    const n = Number(this.fields().priceOverrideCop.trim().replace(',', '.'));

    return this.fields().priceOverrideCop.trim() === '' || !Number.isFinite(n) ? null : n;
  });
  protected readonly request = computed(() => estimateRequestFor(this.lever(), { leverCode: this.chosen(), scope: this.scope(), values: this.values(), priceOverrideCop: this.priceOverride() }));
  protected readonly busy = computed(() => this.pending() || this.facade.estimate.status() === 'loading');
  protected readonly message = computed(() => {
    const error = this.facade.actionError();

    return error && this.facade.saving() === false && this.submitted() ? (isVersionConflict(error) ? CONFLICT_TEXT : error.message) : null;
  });
  private readonly submitted = signal(false);
  protected readonly scopeLine = computed(() => {
    const kg = this.facade.estimate.data()?.scopeBaselineKg ?? scopeBaselineKg(this.base(), this.scope());

    return kg === null ? 'Con combustible y configuración a la vez no mostramos el total del alcance.' : `Aquí hay ${tonnesText(kg)} de tu línea base.`;
  });
  protected readonly declaredLine = computed(() => {
    const i = this.initiative();

    return i ? declaredNote(i, { canManage: this.facade.canManage(), canApprove: this.facade.canApprove() }) : null;
  });

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      this.title().nativeElement.focus();
    });

    // Parte del estado inicial (crear con palanca elegida, o editar), una sola vez.
    effect(() => {
      const edit = this.initiative();
      const code = edit?.leverCode ?? this.leverCode();

      untracked(() => {
        const lever = leverOf(this.levers(), code ?? '');

        this.chosen.set(lever?.code ?? '');
        this.values.set(initialValues(controlsFor(lever), edit?.inputs));
        if (edit) {
          this.fields.set(fieldsOf(edit));
          this.scope.set(edit.scopeFilter);
          this.adoptedId.set(edit.adoptedReferenceId);
        }
      });
    });

    // Estimación viva: con espera, solo con el formulario válido; la última petición gana (ScopedResource).
    effect((onCleanup) => {
      const request = this.request();

      if (!request) {
        untracked(() => {
          this.pending.set(false);
          this.facade.clearEstimate();
        });
        return;
      }

      this.pending.set(true);

      const timer = setTimeout(() => {
        this.pending.set(false);
        this.facade.previewEstimate(request);
      }, ESTIMATE_DEBOUNCE_MS);

      onCleanup(() => clearTimeout(timer));
    });

    // Al terminar de guardar sin error, se cierra; con error se queda con lo escrito (en un conflicto, ya cargó lo vigente).
    effect(() => {
      const saving = this.facade.saving();

      untracked(() => {
        if (!this.submitting() || saving) return;

        this.submitting.set(false);
        if (!this.facade.actionError()) this.dialog().nativeElement.close();
      });
    });
  }

  protected pickLever(code: string): void {
    const lever = leverOf(this.levers(), code);

    this.chosen.set(code);
    this.values.set(initialValues(controlsFor(lever)));
    this.adoptedId.set(null);
    this.dirty.set(true);
  }

  protected setValue(key: string, value: string): void {
    this.values.update((v) => ({ ...v, [key]: value }));
    // Si cambia a mano el valor adoptado, deja de ser «el de la referencia».
    if (this.hint()?.field === key) this.adoptedId.set(null);
  }

  protected setField(key: keyof FormFields, value: string): void {
    this.fields.update((f) => ({ ...f, [key]: value }));
  }

  protected adopt(): void {
    const h = this.hint();

    if (!h) return;

    this.values.update((v) => ({ ...v, [h.field]: String(h.value) }));
    this.adoptedId.set(h.reference.id);
    this.dirty.set(true);
  }

  protected toggleFuel(code: string): void {
    this.scope.update((s) => ({ ...s, fuelCodes: toggleCode(s.fuelCodes, code) }));
    this.dirty.set(true);
  }

  protected toggleConfig(code: string): void {
    this.scope.update((s) => ({ ...s, configurationCodes: toggleCode(s.configurationCodes, code) }));
    this.dirty.set(true);
  }

  protected touch(key: string): void {
    this.touched.update((t) => new Set([...t, key]));
  }

  protected shown(key: string): boolean {
    return this.attempted() || this.touched().has(key);
  }

  /** Error del campo de la palanca (solo después de tocarlo o de intentar guardar). */
  protected invalid(c: FieldControl): string | null {
    return this.shown(c.key) ? validateField(c, this.values()[c.key]) : null;
  }

  protected declareOnly = (l: Lever): boolean => isDeclareOnly(l);
  protected fmt = (n: number): string => formatDecimal(n, 2);
  protected tonnes = (kg: number): string => tonnesText(kg);
  protected pct = (kg: number): string => shareText(shareOfBaseline(kg, this.baselineKg()));

  protected submit(event: Event): void {
    event.preventDefault();
    this.attempted.set(true);

    const lever = this.lever();

    if (!lever || this.facade.saving()) return;
    if (Object.keys(this.fieldErrors()).length > 0 || this.controls().some((c) => validateField(c, this.values()[c.key]) !== null)) return;

    const draft = {
      ...draftFrom(lever, this.fields(), { leverCode: lever.code, scope: this.scope(), values: this.values(), priceOverrideCop: this.priceOverride() }),
      adoptedReferenceId: this.adoptedId(),
    };
    const edit = this.initiative();

    this.submitting.set(true);
    this.submitted.set(true);
    if (edit) {
      // La versión más reciente (si hubo un conflicto, ya se recargó) con lo que la persona escribió.
      const rowVersion = this.facade.initiatives.data()?.find((i) => i.id === edit.id)?.rowVersion ?? edit.rowVersion;
      const changes: Partial<typeof draft> = { ...draft };

      delete changes.leverCode;
      this.facade.updateInitiative(edit.id, { ...changes, rowVersion });
    } else {
      this.facade.createInitiative(draft);
    }
  }

  protected onCancel(event: Event): void {
    if (!this.dirty()) return;

    event.preventDefault();
    void this.requestClose();
  }

  protected async requestClose(): Promise<void> {
    if (this.dirty() && !(await this.confirm.confirm({ title: '¿Descartar los cambios?', message: 'Lo que escribiste no se guardará.', confirmLabel: 'Descartar', cancelLabel: 'Seguir editando', danger: true }))) return;

    this.dialog().nativeElement.close();
  }

}
