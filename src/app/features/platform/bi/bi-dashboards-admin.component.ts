import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BiDashboardAdmin } from '../../../domain/models/analytics-bi';
import { ResourceStateComponent } from '../../../shared/ui/resource-state.component';
import { validatePowerBiUrl } from '../../analytics-bi/embed-url';
import { PRIVACY_NOTE, PRIVACY_TITLE, dateText } from '../../analytics-bi/analytics-bi.view';
import { BiDialogComponent } from './bi-dialog.component';
import { PlatformBiFacade } from './platform-bi.facade';

const ICONS = {
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  info: 'M12 17v-5M12 8h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
} as const;

/** Nombre del host de la dirección (la dirección completa solo se ve al editar o en la vista previa). */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * «Tableros»: el registro de informes de Power BI que ven las empresas. La persona super administradora registra el informe (nombre, descripción y dirección validada
 * aquí y en el servidor), lo ordena, lo activa o desactiva y lo ASIGNA de forma explícita a empresas: nada se asigna solo. Quien decide ve aquí el aviso de privacidad
 * (la persona de empresa no): un informe de «Publicar en la web» es público y muestra lo mismo a todas las empresas asignadas.
 */
@Component({
  selector: 'app-bi-dashboards-admin',
  imports: [ReactiveFormsModule, ResourceStateComponent, BiDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
      .bar p { margin: 0; font-size: 0.86rem; color: var(--c-text2); max-width: 70ch; }
      .btn { min-height: 34px; padding: 0 12px; gap: 6px; white-space: nowrap; }
      .btn svg { width: 16px; height: 16px; }
      .card { padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
      th { padding: 6px 8px; text-align: left; font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 700; color: var(--c-text2); border-bottom: 1px solid var(--c-bd); white-space: nowrap; }
      td { padding: 8px; border-bottom: 1px solid var(--c-bd); vertical-align: middle; }
      tbody tr:last-child td { border-bottom: 0; }
      .name { font-weight: 700; color: var(--c-head); }
      .sub { display: block; font-size: 0.78rem; color: var(--c-text2); font-weight: 400; }
      .st { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border-radius: 999px; font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 700; white-space: nowrap; }
      .st::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .st.on { background: var(--c-success-bg); color: var(--c-success); }
      .st.off { background: var(--c-s3); color: var(--c-text2); }
      .actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
      .actions .btn { min-height: 30px; padding: 0 9px; }
      .empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--c-text2); }
      .scroll { overflow-x: auto; }
      form, .stack { display: grid; gap: 10px; }
      label { display: grid; gap: 3px; font-size: 0.84rem; font-weight: 650; color: var(--c-head); }
      label .input { width: 100%; }
      .check { display: flex; align-items: center; gap: 8px; font-weight: 600; }
      .err { margin: 0; font-size: 0.78rem; color: var(--c-danger); }
      .privacy { display: flex; gap: 8px; margin: 0; padding: 8px 12px; font-size: max(var(--fs-floor, 0rem), 0.78rem); line-height: 1.35; }
      .privacy svg { width: 18px; height: 18px; flex: none; margin-top: 1px; }
      .orgs { display: grid; gap: 2px; max-height: 38dvh; overflow: auto; margin: 0; padding: 0; list-style: none; }
      .orgs label { grid-template-columns: auto 1fr; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 8px; font-weight: 500; }
      .orgs label:hover { background: var(--c-s3); }
      .who { margin: 0; padding-left: 18px; font-size: 0.84rem; max-height: 24dvh; overflow: auto; }
      .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
      iframe { display: block; width: 100%; height: min(60dvh, 560px); border: 1px solid var(--c-bd); border-radius: 10px; }
      .muted { font-size: 0.82rem; color: var(--c-text2); margin: 0; }
    `,
  ],
  template: `
    <div class="bar">
      <p>Registra los informes de Power BI que verán las empresas y asígnalos a las que corresponda. Una empresa solo ve los tableros activos que le asignes aquí.</p>
      <button type="button" class="btn btn-primary" data-testid="new-dashboard" (click)="openForm(null)">Registrar tablero</button>
    </div>

    <app-resource-state [status]="facade.dashboards.status()" [error]="facade.dashboards.error()" (retry)="facade.loadDashboards()">
      <section class="card" aria-label="Tableros registrados">
        @if ((facade.dashboards.data() ?? []).length === 0) {
          <p class="empty" data-testid="no-dashboards">Aún no hay tableros registrados. Registra el primero con la dirección de «Publicar en la web» de Power BI.</p>
        } @else {
          <div class="scroll">
            <table>
              <thead><tr><th scope="col">Tablero</th><th scope="col">Estado</th><th scope="col">Empresas que lo ven</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
              <tbody>
                @for (d of facade.dashboards.data() ?? []; track d.id; let first = $first; let last = $last) {
                  <tr [attr.data-testid]="'dashboard-' + d.id">
                    <td>
                      <span class="name">{{ d.name }}</span>
                      <span class="sub">{{ d.description || hostOf(d.embedUrl) }}<ng-container> · registrado {{ date(d.createdAt) }}</ng-container></span>
                    </td>
                    <td><span class="st" [class.on]="d.isActive" [class.off]="!d.isActive">{{ d.isActive ? 'Activo' : 'Inactivo' }}</span></td>
                    <td data-testid="assigned">{{ assignedText(d) }}</td>
                    <td>
                      <div class="actions">
                        <button type="button" class="btn btn-ghost" [disabled]="first" [attr.aria-label]="'Subir ' + d.name" data-testid="move-up" (click)="facade.move(d, -1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.up" /></svg></button>
                        <button type="button" class="btn btn-ghost" [disabled]="last" [attr.aria-label]="'Bajar ' + d.name" data-testid="move-down" (click)="facade.move(d, 1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.down" /></svg></button>
                        <button type="button" class="btn btn-secondary" data-testid="assign" (click)="openAssign(d)">Asignar empresas</button>
                        <button type="button" class="btn btn-secondary" data-testid="preview" (click)="openPreview(d)">Vista previa</button>
                        <button type="button" class="btn btn-secondary" data-testid="edit" (click)="openForm(d)">Editar</button>
                        <button type="button" class="btn btn-secondary" data-testid="toggle" (click)="facade.setActive(d, !d.isActive)">{{ d.isActive ? 'Desactivar' : 'Activar' }}</button>
                        <button type="button" class="btn btn-ghost" data-testid="delete" (click)="facade.remove(d)">Eliminar</button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </app-resource-state>

    <app-bi-dialog [title]="editing() ? 'Editar tablero' : 'Registrar tablero'" idBase="bi-form" [(open)]="formOpen">
      <form [formGroup]="form" (ngSubmit)="submitForm()" data-testid="dashboard-form" id="bi-dashboard-form">
        <label>Nombre<input class="input" formControlName="name" maxlength="80" autocomplete="off" data-testid="field-name" /></label>
        @if (form.controls.name.touched && form.controls.name.invalid) { <p class="err" role="alert">El nombre debe tener entre 3 y 80 caracteres.</p> }
        <label>Descripción (opcional)<input class="input" formControlName="description" maxlength="300" autocomplete="off" data-testid="field-description" /></label>
        <label>Dirección del informe (Publicar en la web)<input class="input" formControlName="embedUrl" maxlength="500" autocomplete="off" inputmode="url" placeholder="https://app.powerbi.com/view?r=…" data-testid="field-url" /></label>
        @if (form.controls.embedUrl.touched && urlInvalid()) { <p class="err" role="alert" data-testid="url-error">Debe ser https de app.powerbi.com (o un subdominio de powerbi.com) con ruta /view o /reportEmbed.</p> }
        <label class="check"><input type="checkbox" formControlName="isActive" data-testid="field-active" />Activo (lo ven las empresas asignadas)</label>
        @if (facade.saveError(); as error) { <p class="err" role="alert" data-testid="save-error">{{ error.message }}</p> }
      </form>
      <button dialog-actions type="submit" form="bi-dashboard-form" class="btn btn-primary" data-testid="save-dashboard" [disabled]="facade.saving()" [attr.aria-busy]="facade.saving()">{{ facade.saving() ? 'Guardando…' : 'Guardar' }}</button>
    </app-bi-dialog>

    <app-bi-dialog [title]="'Asignar «' + (assigning()?.name ?? '') + '» a empresas'" idBase="bi-assign" closeLabel="Cancelar" [(open)]="assignOpen">
      @if (step() === 'pick') {
        <div class="stack" data-testid="assign-pick">
          <div class="row">
            <input class="input" type="search" aria-label="Buscar empresa" placeholder="Buscar empresa…" data-testid="org-search" [value]="search()" (input)="onSearch($event)" />
            <span class="muted" data-testid="selected-count">{{ selected().size === 1 ? '1 empresa elegida' : selected().size + ' empresas elegidas' }}</span>
          </div>
          @if (facade.picker.status() === 'error') { <p class="err" role="alert">No se pudo cargar la lista de empresas.</p> }
          <ul class="orgs" aria-label="Empresas">
            @for (o of facade.picker.data()?.items ?? []; track o.id) {
              <li><label><input type="checkbox" [checked]="selected().has(o.id)" [attr.data-testid]="'org-' + o.id" (change)="toggle(o.id, o.name)" /><span>{{ o.name }}@if (!o.isActive) { <span class="muted"> (inactiva)</span> }</span></label></li>
            }
          </ul>
          @if ((facade.picker.data()?.total ?? 0) > (facade.picker.data()?.items?.length ?? 0)) { <p class="muted">Se muestran las primeras {{ facade.picker.data()?.items?.length }} de {{ facade.picker.data()?.total }}: busca por nombre para encontrar otras.</p> }
        </div>
      } @else {
        <div class="stack" data-testid="assign-confirm">
          <p><strong data-testid="confirm-title">{{ selected().size === 0 ? 'Ninguna empresa verá este tablero.' : 'Lo verán todas las personas con acceso a Analítica BI de ' + (selected().size === 1 ? 'esta empresa:' : 'estas ' + selected().size + ' empresas:') }}</strong></p>
          <ul class="who" data-testid="confirm-list">@for (n of selectedNames(); track n) { <li>{{ n }}</li> }</ul>
          @if (diff().added > 0 || diff().removed > 0) { <p class="muted" data-testid="confirm-diff">Se agregan {{ diff().added }} y se quitan {{ diff().removed }} respecto a la asignación actual.</p> }
          <p class="alert alert-warning privacy" data-testid="privacy">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.info" /></svg>
            <span><strong>{{ privacyTitle }}.</strong> {{ privacy }}</span>
          </p>
          @if (facade.saveError(); as error) { <p class="err" role="alert" data-testid="assign-error">{{ error.message }}</p> }
        </div>
      }
      @if (step() === 'pick') {
        <button dialog-actions type="button" class="btn btn-primary" data-testid="assign-review" (click)="step.set('confirm')">Revisar y confirmar</button>
      }
      @if (step() === 'confirm') {
        <button dialog-actions type="button" class="btn btn-secondary" data-testid="assign-back" (click)="step.set('pick')">Volver</button>
      }
      @if (step() === 'confirm') {
        <button dialog-actions type="button" class="btn btn-primary" data-testid="assign-confirm-btn" [disabled]="facade.saving()" [attr.aria-busy]="facade.saving()" (click)="confirmAssign()">{{ facade.saving() ? 'Guardando…' : 'Confirmar asignación' }}</button>
      }
    </app-bi-dialog>

    <app-bi-dialog [title]="'Vista previa: ' + (previewing()?.name ?? '')" idBase="bi-preview" [(open)]="previewOpen">
      @if (previewSrc(); as src) {
        <iframe data-testid="preview-frame" title="Vista previa del tablero" [src]="src" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" referrerpolicy="strict-origin-when-cross-origin"></iframe>
      } @else {
        <p class="err" role="alert" data-testid="preview-invalid">La dirección guardada no es válida: edítala.</p>
      }
    </app-bi-dialog>
  `,
})
export class BiDashboardsAdminComponent {
  protected readonly facade = inject(PlatformBiFacade);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly icons = ICONS;
  protected readonly privacy = PRIVACY_NOTE;
  protected readonly privacyTitle = PRIVACY_TITLE;
  protected readonly hostOf = hostOf;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    description: [''],
    embedUrl: ['', [Validators.required]],
    isActive: [true],
  });

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<BiDashboardAdmin | null>(null);
  protected readonly assignOpen = signal(false);
  protected readonly assigning = signal<BiDashboardAdmin | null>(null);
  protected readonly step = signal<'pick' | 'confirm'>('pick');
  protected readonly search = signal('');
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly previewOpen = signal(false);
  protected readonly previewing = signal<BiDashboardAdmin | null>(null);

  protected readonly selectedNames = computed(() => [...this.selected()].map((id) => this.names().get(id) ?? id).sort((a, b) => a.localeCompare(b, 'es')));
  protected readonly diff = computed(() => {
    const before = new Set((this.assigning()?.organizations ?? []).map((item) => item.id));
    const now = this.selected();

    return { added: [...now].filter((id) => !before.has(id)).length, removed: [...before].filter((id) => !now.has(id)).length };
  });
  protected readonly previewSrc = computed(() => {
    const url = validatePowerBiUrl(this.previewing()?.embedUrl);

    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.facade.loadDashboards();
  }

  protected date(iso: string): string {
    return dateText(iso);
  }

  protected assignedText(d: BiDashboardAdmin): string {
    const n = d.organizations.length;

    if (n === 0) return 'Ninguna (nadie lo ve todavía)';
    if (n <= 2) return d.organizations.map((item) => item.name).join(', ');

    return `${n} empresas: ${d.organizations.slice(0, 2).map((item) => item.name).join(', ')}…`;
  }

  protected urlInvalid(): boolean {
    return validatePowerBiUrl(this.form.controls.embedUrl.value) === null;
  }

  protected openForm(dashboard: BiDashboardAdmin | null): void {
    this.facade.clearSaveError();
    this.editing.set(dashboard);
    this.form.reset({ name: dashboard?.name ?? '', description: dashboard?.description ?? '', embedUrl: dashboard?.embedUrl ?? '', isActive: dashboard?.isActive ?? true });
    this.formOpen.set(true);
  }

  protected submitForm(): void {
    this.form.markAllAsTouched();

    const url = validatePowerBiUrl(this.form.controls.embedUrl.value);

    if (this.form.invalid || url === null) return;

    const { name, description, isActive } = this.form.getRawValue();

    this.facade.saveDashboard(this.editing()?.id ?? null, { name: name.trim(), description: description.trim() || null, embedUrl: url, isActive }, () => this.formOpen.set(false));
  }

  protected openAssign(dashboard: BiDashboardAdmin): void {
    this.facade.clearSaveError();
    this.assigning.set(dashboard);
    this.step.set('pick');
    this.search.set('');
    this.selected.set(new Set(dashboard.organizations.map((item) => item.id)));
    this.names.set(new Map(dashboard.organizations.map((item) => [item.id, item.name])));
    this.facade.searchPicker('');
    this.assignOpen.set(true);
  }

  protected onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;

    this.search.set(value);

    if (this.searchTimer) clearTimeout(this.searchTimer);

    this.searchTimer = setTimeout(() => this.facade.searchPicker(value), 250);
  }

  protected toggle(id: string, name: string): void {
    const next = new Set(this.selected());

    if (next.has(id)) next.delete(id);
    else next.add(id);

    this.selected.set(next);
    this.names.set(new Map(this.names()).set(id, name));
  }

  protected confirmAssign(): void {
    const dashboard = this.assigning();

    if (dashboard) this.facade.assign(dashboard, [...this.selected()], () => this.assignOpen.set(false));
  }

  protected openPreview(dashboard: BiDashboardAdmin): void {
    this.previewing.set(dashboard);
    this.previewOpen.set(true);
  }
}
