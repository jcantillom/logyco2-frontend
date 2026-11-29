import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { ReductionWizardBaseComponent } from './reduction-wizard-base.component';
import { ReductionWizardReviewComponent, CreationMode } from './reduction-wizard-review.component';
import { ReductionWizardRulesComponent } from './reduction-wizard-rules.component';
import { ReductionWizardTargetComponent } from './reduction-wizard-target.component';
import {
  FIELD_STEP,
  FieldErrors,
  WIZARD_STEPS,
  WizardForm,
  WizardStep,
  buildDraft,
  canAdvance,
  defaultTargetYear,
  firstInvalidStep,
  initialForm,
  isDirty,
  mapCreateError,
  patchForm,
  stepErrors,
  visibleErrors,
} from './reduction-wizard.model';
import { WizardViewportService } from './reduction-wizard.viewport';
import { ReductionPlanFacade } from './reduction.facade';
import { ICONS, REDUCTION_STYLES } from './reduction.styles';
import { measureFor, measureText } from './reduction.view';
import { PlanWizardLauncher } from './reduction.wizard';

type Phase = 'edit' | 'creating' | 'activating' | 'activation-failed' | 'done';

const VERY_DEMANDING_TEXT = 'Tu meta pide un esfuerzo por año mayor al habitual. Revisa la trayectoria y las iniciativas que la sostendrían.';

/**
 * Asistente de creación del plan (unidad F3): un diálogo modal de 4 pasos (Base · Objetivo · Alcance y reglas · Revisar y crear) que se monta UNA vez en el contenedor del módulo
 * y se abre cuando `PlanWizardLauncher.current()` trae una solicitud. Crea el plan como borrador con `facade.createPlan()` y, si quien lo usa puede aprobar y no hay otro plan
 * activo, ofrece «Crear y activar» (`facade.activatePlan()`, con confirmación de que se congela la línea base). Esc o la X piden confirmación si hay cambios sin guardar.
 * Todo dato sale del facade (vista previa de la línea base, plantillas de trayectoria); lo que valida el dominio lo valida el servidor y sus errores vuelven al campo que los causó.
 * Cabe en la ventana sin scroll: sus medidas salen de `WizardViewportService` (alto de la ventana menos un margen).
 */
@Component({
  selector: 'app-reduction-wizard',
  imports: [ReductionWizardBaseComponent, ReductionWizardTargetComponent, ReductionWizardRulesComponent, ReductionWizardReviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'viewport.measure()', '(click)': 'onDialogClick($event)' },
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: contents; }
      dialog.wz { padding: 0; border: 0; border-radius: 18px; overflow: hidden; color: var(--c-text); background: var(--c-sf); box-shadow: 0 24px 70px rgb(81 83 74 / 38%); max-width: none; max-height: none; }
      dialog.wz::backdrop { background: rgb(81 83 74 / 55%); }
      dialog.wz[open] { display: flex; flex-direction: column; }
      .frame { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
      .head { flex: none; padding: 14px 24px 0; border-bottom: 1px solid var(--c-bd); background: var(--c-sf); }
      .head-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .head h2 { margin: 0; font-size: 1.15rem; font-weight: 800; letter-spacing: -0.02em; color: var(--c-head); }
      .x { all: unset; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; cursor: pointer; color: var(--c-text2); }
      .x:hover { background: var(--c-s3); color: var(--c-head); }
      .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .x svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      ol.steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; margin: 10px 0 0; padding: 0; list-style: none; }
      ol.steps li { min-width: 0; }
      .st { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 0 2px 8px; border-bottom: 3px solid transparent; font-size: 0.84rem; font-weight: 650; color: var(--c-mu); cursor: default; }
      .st[data-reach='true'] { cursor: pointer; color: var(--c-text2); }
      .st[data-reach='true']:hover { color: var(--c-head); }
      .st[aria-current='step'] { color: var(--c-head); border-bottom-color: var(--c-primary); }
      .st[data-done='true'] { border-bottom-color: var(--c-secondary); }
      .st:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; border-radius: 6px; }
      .dot { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--c-s3); color: var(--c-text2); font-size: 0.75rem; font-weight: 800; font-variant-numeric: tabular-nums; }
      .st[aria-current='step'] .dot { background: var(--c-primary); color: #fff; }
      .st[data-done='true'] .dot { background: var(--c-secondary); color: #fff; }
      .dot svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
      .st span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .main { flex: 1 1 0; min-height: 0; overflow: hidden; outline: 0; background: var(--c-bg); }
      .main > * { display: block; height: 100%; }
      .foot { flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 24px; border-top: 1px solid var(--c-bd); background: var(--c-s2); }
      .foot .count { margin-right: auto; font-size: 0.8rem; color: var(--c-mu); }
      .foot .btn:focus-visible, .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .done { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; height: 100%; padding: 24px; text-align: center; }
      .done h3 { margin: 0; font-size: 1.4rem; font-weight: 800; letter-spacing: -0.02em; color: var(--c-head); }
      .done p { margin: 0; max-width: 52ch; color: var(--c-text2); line-height: 1.45; }
      .done .figures { font-size: 1rem; font-weight: 700; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .seal { width: 76px; height: 76px; }
      .seal circle { fill: color-mix(in srgb, var(--c-secondary) 16%, var(--c-sf)); stroke: var(--c-secondary); stroke-width: 3; }
      .seal path { fill: none; stroke: var(--c-secondary); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 0; animation: draw 0.5s cubic-bezier(0.22, 1, 0.36, 1) 0.15s backwards; }
      .done .note { text-align: left; }
      .busy { display: grid; place-items: center; height: 100%; color: var(--c-text2); font-weight: 650; }
      @keyframes draw { from { stroke-dashoffset: 40; } }
      @media (prefers-reduced-motion: reduce) { .seal path { animation: none; } }
      dialog.wz[data-tier='compact'] .head { padding-top: 10px; }
      dialog.wz[data-tier='compact'] .foot { padding: 8px 24px; }
      @media (max-width: 720px) { ol.steps .st span:last-child { display: none; } }
    `,
  ],
  template: `
    <dialog #dialog class="wz" aria-labelledby="wz-title" data-testid="wizard" [attr.data-tier]="size().tier" [style.width.px]="size().width" [style.height.px]="size().height" (cancel)="onCancel($event)" (close)="onNativeClose()">
      @if (launcher.current()) {
        <div class="frame">
          <header class="head">
            <div class="head-top">
              <h2 id="wz-title">Nuevo plan de reducción</h2>
              <button type="button" class="x" aria-label="Cerrar el asistente" data-testid="wizard-close" (click)="requestClose()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            </div>
            <ol class="steps" aria-label="Progreso del asistente" data-testid="stepper">
              @for (s of steps; track s.id; let i = $index) {
                <li>
                  <button type="button" class="st" [attr.aria-current]="phase() === 'done' ? null : i === step() ? 'step' : null" [attr.data-done]="phase() === 'done' || i < step()" [attr.data-reach]="canGo(i)" [attr.aria-disabled]="!canGo(i)" [attr.data-testid]="'stepper-' + s.id" (click)="go(i)">
                    <span class="dot" aria-hidden="true">@if (phase() === 'done' || i < step()) { <svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19 7" /></svg> } @else { {{ i + 1 }} }</span>
                    <span>{{ s.label }}</span>
                  </button>
                </li>
              }
            </ol>
          </header>

          <p id="wz-step-title" class="sr-only" role="status" aria-live="polite" data-testid="step-announce">{{ announce() }}</p>
          <div #panel class="main" tabindex="-1" role="group" aria-labelledby="wz-step-title" data-testid="wizard-panel" (keydown.enter)="onEnter($event)">
            @if (phase() === 'done') {
              <div class="done" data-testid="wizard-done">
                <svg class="seal" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36" /><path d="M24 41 35 52 57 28" /></svg>
                <h3 id="wz-done-title">{{ activated() ? 'Tu plan quedó activo' : 'Tu plan quedó como borrador' }}</h3>
                <p class="figures" data-testid="done-figures">{{ doneFigures() }}</p>
                <p>{{ activated() ? 'Tu línea base quedó congelada. Ahora suma las iniciativas con las que vas a llegar.' : 'Revísalo con calma. Quien pueda aprobar lo activa cuando esté listo.' }}</p>
                @if (serverWarning()) { <p class="note warn" data-testid="done-warning">{{ serverWarning() }}</p> }
              </div>
            } @else if (phase() === 'creating' || phase() === 'activating') {
              <div class="busy" role="status" data-testid="wizard-busy">{{ phase() === 'creating' ? 'Creando tu plan…' : 'Activando y congelando tu línea base…' }}</div>
            } @else {
              @switch (step()) {
                @case (0) {
                  <app-reduction-wizard-base [form]="form()" [preview]="facade.preview.data()" [status]="facade.preview.status()" [errors]="errors()" [tier]="size().tier" (patch)="patch($event)" (retry)="facade.loadPreview(form().baselineYear ?? undefined)" />
                }
                @case (1) {
                  <app-reduction-wizard-target [form]="form()" [preview]="facade.preview.data()" [references]="references()" [errors]="errors()" [tier]="size().tier" (patch)="patch($event)" />
                }
                @case (2) {
                  <app-reduction-wizard-rules [form]="form()" [preview]="facade.preview.data()" [errors]="errors()" [tier]="size().tier" (patch)="patch($event)" />
                }
                @default {
                  <app-reduction-wizard-review [form]="form()" [preview]="facade.preview.data()" [references]="references()" [errors]="errors()" [tier]="size().tier" [mode]="mode()" [error]="banner()" (patch)="patch($event)" />
                }
              }
            }
          </div>

          <footer class="foot">
            @if (phase() === 'done') {
              <button type="button" class="btn btn-primary" data-testid="wizard-finish" (click)="closeNow()">Ver mi plan</button>
            } @else {
              <span class="count" data-testid="step-count">Paso {{ step() + 1 }} de {{ steps.length }}</span>
              <button type="button" class="btn btn-ghost" data-testid="wizard-cancel" [disabled]="busy()" (click)="requestClose()">{{ createdId() ? 'Cerrar' : 'Cancelar' }}</button>
              @if (!createdId()) {
                <button type="button" class="btn btn-secondary" data-testid="wizard-back" [disabled]="step() === 0 || busy()" (click)="back()">Atrás</button>
              }
              @if (step() < 3) {
                <button type="button" class="btn btn-primary" data-testid="wizard-next" [disabled]="nextDisabled()" (click)="next()">Siguiente</button>
              } @else if (createdId()) {
                <button type="button" class="btn btn-primary" data-testid="wizard-retry-activate" [disabled]="busy()" (click)="retryActivation()">Activar el plan</button>
              } @else {
                <button type="button" class="btn" [class.btn-secondary]="canActivate()" [class.btn-primary]="!canActivate()" data-testid="wizard-create-draft" [disabled]="busy()" (click)="create(false)">Crear borrador</button>
                @if (canActivate()) { <button type="button" class="btn btn-primary" data-testid="wizard-create-activate" [disabled]="busy()" (click)="create(true)">Crear y activar</button> }
              }
            }
          </footer>
        </div>
      }
    </dialog>
  `,
})
export class ReductionWizardComponent {
  protected readonly launcher = inject(PlanWizardLauncher);
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly viewport = inject(WizardViewportService);
  private readonly confirm = inject(ConfirmService);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly steps = WIZARD_STEPS;
  protected readonly icons = ICONS;
  protected readonly size = this.viewport.size;
  protected readonly form = signal<WizardForm>(initialForm(null));
  protected readonly step = signal<WizardStep>(0);
  protected readonly phase = signal<Phase>('edit');
  protected readonly banner = signal<string | null>(null);

  private readonly initial = signal<WizardForm>(initialForm(null));
  private readonly furthest = signal<WizardStep>(0);
  private readonly attempted = signal<ReadonlySet<WizardStep>>(new Set());
  private readonly serverFields = signal<FieldErrors>({});
  private readonly activeSeen = signal(false);
  protected readonly createdId = signal<string | null>(null);
  protected readonly activated = signal(false);
  private wantActivate = false;
  private initialYearRequested: number | null = null;

  protected readonly references = computed(() => this.facade.pathwayReferences.data() ?? []);
  private readonly context = computed(() => ({ preview: this.facade.preview.data(), references: this.references() }));
  protected readonly busy = computed(() => this.phase() === 'creating' || this.phase() === 'activating');
  protected readonly hasActive = computed(() => this.activeSeen() || (this.facade.plans.data() ?? []).some((p) => p.status === 'ACTIVE'));
  protected readonly mode = computed<CreationMode>(() => (!this.facade.canApprove() ? 'DRAFT_ONLY_NO_APPROVE' : this.hasActive() ? 'DRAFT_ONLY_HAS_ACTIVE' : 'ACTIVATE_OR_DRAFT'));
  protected readonly canActivate = computed(() => this.mode() === 'ACTIVATE_OR_DRAFT');
  protected readonly errors = computed<FieldErrors>(() => {
    const step = this.step();
    const own = visibleErrors(stepErrors(step, this.form(), this.context()), this.form(), this.attempted().has(step));
    const server = Object.fromEntries(Object.entries(this.serverFields()).filter(([key]) => FIELD_STEP[key as keyof typeof FIELD_STEP] === step));

    return { ...own, ...server };
  });
  protected readonly nextDisabled = computed(() => this.busy() || (this.step() === 0 && this.form().baselineYear !== null && !canAdvance(0, this.form(), this.context()) && Object.keys(stepErrors(0, this.form(), this.context())).length === 0));
  protected readonly announce = computed(() => (this.phase() === 'done' ? 'Plan creado' : `Paso ${this.step() + 1} de ${this.steps.length}: ${this.steps[this.step()].label}`));
  protected readonly doneFigures = computed(() => {
    const f = this.form();
    const base = this.context().preview?.baseline;
    const measure = measureFor(f.targetKind);
    const kg = f.targetKind === 'ABSOLUTE' ? base?.kgCo2 : (base?.kgPerTkm ?? null);

    return `${f.name.trim()} · ${f.baselineYear} → ${f.targetYear}${kg === null || kg === undefined ? '' : ` · base ${measureText(kg, measure)}`}`;
  });
  protected readonly serverWarning = computed(() => {
    const plan = this.facade.plan.data();

    return plan && plan.id === this.createdId() && plan.warnings.includes('VERY_DEMANDING') ? VERY_DEMANDING_TEXT : null;
  });

  constructor() {
    this.viewport.measure();

    effect(() => {
      const request = this.launcher.current();

      untracked(() => (request ? this.open(request.baselineYear) : this.closeDialog()));
    });

    // La vista previa propone el año base cuando nadie lo pidió (sin que cuente como un cambio de la persona).
    effect(() => {
      const preview = this.facade.preview.data();

      untracked(() => {
        if (!this.launcher.current() || !preview || this.form().baselineYear !== null || this.phase() !== 'edit') return;

        const year = preview.suggestedYear ?? preview.year;

        if (year === null) return;

        const next = initialForm(year);

        this.form.set(next);
        this.initial.set(next);
        if (preview.year !== year) this.facade.loadPreview(year);
      });
    });

    // Crear y activar son dos pasos del facade: cada uno termina cuando `saving` vuelve a falso.
    effect(() => {
      const saving = this.facade.saving();

      untracked(() => this.onSaved(saving));
    });

    inject(DestroyRef).onDestroy(() => {
      if (this.launcher.current()) this.launcher.dismiss();
    });
  }

  /* ───────────── Abrir y cerrar ───────────── */

  private open(baselineYear: number | null): void {
    if (!this.facade.canManage()) return this.launcher.dismiss();

    const form = initialForm(baselineYear);

    this.form.set(form);
    this.initial.set(form);
    this.step.set(0);
    this.furthest.set(0);
    this.attempted.set(new Set());
    this.serverFields.set({});
    this.banner.set(null);
    this.phase.set('edit');
    this.createdId.set(null);
    this.activated.set(false);
    this.activeSeen.set(false);
    this.initialYearRequested = baselineYear;
    this.facade.loadCatalog();
    this.facade.loadPreview(baselineYear ?? undefined);

    const element = this.dialog().nativeElement;

    if (!element.open) element.showModal();
    this.focusPanel();
  }

  private closeDialog(): void {
    const element = this.dialog().nativeElement;

    if (element.open) element.close();
  }

  /** Cierra sin preguntar (ya se confirmó, o no hay nada que perder). */
  protected closeNow(): void {
    const year = this.form().baselineYear;

    // Si se exploraron otros años, la vista previa vuelve al año con el que se abrió (el estado vacío la comparte).
    if (this.phase() !== 'done' && year !== this.initialYearRequested && this.facade.preview.data()) this.facade.loadPreview(this.initialYearRequested ?? undefined);
    this.launcher.dismiss();
  }

  protected async requestClose(): Promise<void> {
    if (this.busy()) return;

    if (this.phase() === 'done' || (!isDirty(this.form(), this.initial()) && !this.createdId())) return this.closeNow();

    const discard = await this.confirm.confirm({
      title: this.createdId() ? 'Salir sin activar' : 'Descartar el plan',
      message: this.createdId() ? 'Tu plan queda como borrador. Podrás activarlo después.' : 'Perderás lo que elegiste hasta ahora.',
      confirmLabel: this.createdId() ? 'Salir' : 'Descartar',
      cancelLabel: 'Seguir editando',
      danger: !this.createdId(),
    });

    if (discard) this.closeNow();
  }

  protected onCancel(event: Event): void {
    event.preventDefault();
    void this.requestClose();
  }

  protected onNativeClose(): void {
    if (this.launcher.current()) this.launcher.dismiss();
  }

  /** Un enlace del asistente (p. ej. «Ir a Vehículos») saca a la persona de la pantalla: se cierra sin preguntar. */
  protected onDialogClick(event: Event): void {
    if ((event.target as HTMLElement | null)?.closest('a')) this.closeNow();
  }

  /* ───────────── Navegación ───────────── */

  protected canGo(index: number): boolean {
    return !this.busy() && !this.createdId() && this.phase() !== 'done' && index <= this.furthest() && index !== this.step();
  }

  protected go(index: number): void {
    if (this.canGo(index)) this.setStep(index as WizardStep);
  }

  protected back(): void {
    if (this.step() > 0) this.setStep((this.step() - 1) as WizardStep);
  }

  protected next(): void {
    const step = this.step();

    if (!canAdvance(step, this.form(), this.context())) {
      this.attempted.update((set) => new Set(set).add(step));
      this.focusInvalid();

      return;
    }

    if (step < 3) this.setStep((step + 1) as WizardStep);
  }

  /** Intro avanza desde un campo de texto (nunca crea el plan: eso es un botón). */
  protected onEnter(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (!target || target.tagName !== 'INPUT' || (target as HTMLInputElement).type === 'range' || this.step() === 3 || this.nextDisabled()) return;

    event.preventDefault();
    this.next();
  }

  private setStep(step: WizardStep): void {
    this.step.set(step);
    this.furthest.update((f) => (step > f ? step : f));
    this.focusPanel();
  }

  private focusPanel(): void {
    afterNextRender(() => this.panel()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  private focusInvalid(): void {
    afterNextRender(
      () => {
        const invalid = this.dialog().nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');

        (invalid ?? this.panel()?.nativeElement)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /* ───────────── Formulario ───────────── */

  protected patch(change: Partial<WizardForm>): void {
    const current = this.form();
    let next = patchForm(current, change);

    // Al cambiar el año base, el año meta propuesto lo acompaña mientras la persona no lo haya cambiado.
    if (change.baselineYear !== undefined && change.baselineYear !== null && change.baselineYear !== current.baselineYear) {
      if (current.baselineYear !== null && current.targetYear === String(defaultTargetYear(current.baselineYear))) next = patchForm(next, { targetYear: String(defaultTargetYear(change.baselineYear)) });
      this.facade.loadPreview(change.baselineYear);
    }

    this.form.set(next);
    this.serverFields.update((fields) => Object.fromEntries(Object.entries(fields).filter(([key]) => FIELD_STEP[key as keyof typeof FIELD_STEP] !== this.step())));
    if (this.banner() && this.phase() === 'edit') this.banner.set(null);
  }

  /* ───────────── Crear ───────────── */

  protected async create(activate: boolean): Promise<void> {
    const form = this.form();
    const draft = buildDraft(form, this.context());

    if (!draft) {
      const invalid = firstInvalidStep(form, this.context());

      if (invalid !== null) {
        this.attempted.update((set) => new Set(set).add(invalid));
        this.setStep(invalid);
        this.focusInvalid();
      }

      return;
    }

    if (activate) {
      const ok = await this.confirm.confirm({
        title: 'Crear y activar el plan',
        message: `Al activarlo se congela tu línea base ${form.baselineYear} y ya no cambia sola: para recalcularla hará falta un motivo y una nota. ¿Activar?`,
        confirmLabel: 'Crear y activar',
        cancelLabel: 'Todavía no',
      });

      if (!ok) return;
    }

    this.wantActivate = activate;
    this.banner.set(null);
    this.serverFields.set({});
    this.phase.set('creating');
    this.facade.createPlan(draft);

    // El facade no hace nada sin permiso o con otra acción en curso: no hay respuesta que esperar.
    if (!this.facade.saving()) this.phase.set('edit');
  }

  protected retryActivation(): void {
    this.banner.set(null);
    this.phase.set('activating');
    this.facade.activatePlan();

    if (!this.facade.saving()) this.phase.set('activation-failed');
  }

  private onSaved(saving: boolean): void {
    const phase = this.phase();

    if (saving || (phase !== 'creating' && phase !== 'activating')) return;

    const error = this.facade.actionError();

    if (phase === 'creating') {
      if (error) {
        const mapped = mapCreateError(error, this.form(), this.context());

        this.serverFields.set(mapped.fields);
        this.banner.set(mapped.banner);
        this.phase.set('edit');
        this.attempted.update((set) => new Set(set).add(mapped.step));
        this.setStep(mapped.step);
        if (mapped.blocksActivation) this.activeSeen.set(true);

        return;
      }

      this.createdId.set(this.facade.planId());

      if (this.wantActivate) {
        this.phase.set('activating');
        this.facade.activatePlan();

        if (!this.facade.saving()) this.failActivation('No pudimos activarlo ahora. Tu plan quedó como borrador.');

        return;
      }

      this.phase.set('done');
      this.focusPanel();

      return;
    }

    if (error) {
      if (error.code === 'PLAN_ALREADY_ACTIVE') this.activeSeen.set(true);
      this.failActivation(`${error.message} Tu plan quedó como borrador.`);

      return;
    }

    this.activated.set(true);
    this.phase.set('done');
    this.focusPanel();
  }

  private failActivation(message: string): void {
    this.banner.set(message);
    this.phase.set('activation-failed');
    this.step.set(3);
    this.focusPanel();
  }
}
