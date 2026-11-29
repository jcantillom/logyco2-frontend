import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ResourceStateComponent } from '../../../shared/ui/resource-state.component';
import { PlatformBiFacade } from './platform-bi.facade';
import { PRIVACY_TITLE, PRIVACY_NOTE, dateTimeText } from '../../analytics-bi/analytics-bi.view';
import { BiDatasetListComponent } from './bi-dataset-list.component';
import { BiDialogComponent } from './bi-dialog.component';
import { BiTokenTableComponent } from './bi-token-table.component';
import { copyText } from './bi-copy';
import { TOKEN_PLACEHOLDER } from './power-query-script';

type Copied = 'secret' | 'script' | 'url' | null;

/** Vigencias que se ofrecen al crear un token (el servidor admite 1 a 730 días y usa 365 por defecto). */
const VALIDITY_OPTIONS = [
  { days: 90, label: '90 días' },
  { days: 180, label: '6 meses' },
  { days: 365, label: '1 año (recomendado)' },
  { days: 730, label: '2 años (máximo)' },
] as const;

const ICONS = {
  ok: 'M5 12l4.5 4.5L19 7',
  wait: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  key: 'M14 10a4 4 0 1 0-3.9 4L15 19h3v-3h3v-3h-3.2M8 9h.01',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  info: 'M12 17v-5M12 8h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
} as const;

/**
 * Pestaña «Conexión de datos»: lo que necesita un administrador para que Power BI extraiga los datos calculados de la plataforma (feed de solo lectura por empresa).
 * Estado de la conexión, tres pasos guiados (token, script de Power Query M, actualización programada), tokens y catálogo de conjuntos con su diccionario.
 * Solo lectura con `bi:read`; crear y revocar tokens, solo con `bi:manage`. El secreto de un token nuevo se muestra una vez, con aviso explícito, y no se guarda en ningún lado.
 */
@Component({
  selector: 'app-bi-connection',
  imports: [ReactiveFormsModule, ResourceStateComponent, BiTokenTableComponent, BiDatasetListComponent, BiDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; flex: 1 1 0; min-height: 0; }
      .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 10px; align-items: start; }
      .col { display: grid; gap: 10px; min-width: 0; }
      .card { min-width: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .status { display: flex; align-items: center; gap: 12px; }
      .badge { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: 50%; }
      .badge svg { width: 20px; height: 20px; }
      .badge.pulling { background: var(--c-success-bg); color: var(--c-success); }
      .badge.waiting { background: var(--c-warning-bg); color: var(--c-warning); }
      .badge.no-token { background: var(--c-s3); color: var(--c-text2); }
      .status h2 { margin: 0; font-size: 1rem; color: var(--c-head); }
      .status p { margin: 0; font-size: 0.84rem; color: var(--c-text2); }
      .url { display: flex; align-items: center; gap: 6px; margin-top: 6px; min-width: 0; }
      .url code { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 4px 8px; border-radius: 8px; background: var(--c-s3); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; color: var(--c-head); }
      ol { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; counter-reset: step; }
      li.step { display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 10px; }
      li.step::before { counter-increment: step; content: counter(step); display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--c-ok-soft); color: var(--c-accent); font-size: 0.82rem; font-weight: 800; }
      .step h3 { margin: 0 0 2px; font-size: 0.92rem; color: var(--c-head); }
      .step p { margin: 0 0 4px; font-size: 0.82rem; color: var(--c-text2); }
      .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
      .row .input { min-height: 34px; width: auto; flex: 1 1 130px; min-width: 0; }
      .btn { min-height: 34px; padding: 0 12px; gap: 6px; white-space: nowrap; }
      .btn svg { width: 16px; height: 16px; }
      .field-err { margin: 2px 0 0; font-size: 0.78rem; color: var(--c-danger); }
      .secret { display: grid; gap: 6px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--c-primary) 40%, transparent); border-radius: 12px; background: var(--c-ok-soft); }
      .secret strong { font-size: 0.84rem; color: var(--c-accent); }
      .secret input { width: 100%; min-height: 34px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
      .live { min-height: 1.1em; font-size: max(var(--fs-floor, 0rem), 0.78rem); font-weight: 650; color: var(--c-success); }
      .privacy { display: flex; gap: 8px; margin: 0; padding: 8px 12px; font-size: max(var(--fs-floor, 0rem), 0.78rem); line-height: 1.35; }
      .privacy svg { width: 18px; height: 18px; flex: none; margin-top: 1px; }
      pre { margin: 0; padding: 10px 12px; max-height: 50dvh; overflow: auto; border-radius: 10px; background: var(--c-s3); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; line-height: 1.4; white-space: pre; }
      @media (max-width: 1000px) { .grid { grid-template-columns: minmax(0, 1fr); } }
      @media (prefers-reduced-motion: no-preference) { .secret { animation: pop 0.22s cubic-bezier(0.16, 1, 0.3, 1); } }
      @keyframes pop { from { opacity: 0; transform: translateY(-4px); } }
    `,
  ],
  template: `
    <app-resource-state [status]="facade.catalog.status()" [error]="facade.catalog.error()" [fill]="true" (retry)="facade.loadConnection()">
      <div class="grid">
        <div class="col">
          <section class="card" aria-label="Estado de la conexión" data-testid="status">
            <div class="status">
              <span class="badge" [class]="'badge ' + facade.feedState()" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path [attr.d]="facade.feedState() === 'pulling' ? icons.ok : facade.feedState() === 'waiting' ? icons.wait : icons.key" /></svg>
              </span>
              <div>
                <h2 data-testid="status-title">{{ statusTitle() }}</h2>
                <p data-testid="status-detail">{{ statusDetail() }}</p>
              </div>
            </div>
            @if (facade.feedUrl(); as feed) {
              <div class="url">
                <code data-testid="feed-url" [attr.title]="feed">{{ feed }}</code>
                <button type="button" class="btn btn-ghost" data-testid="copy-url" aria-label="Copiar la dirección del feed" (click)="copy('url', feed)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.copy" /></svg>Copiar</button>
              </div>
            }
          </section>

          <section class="card" aria-label="Cómo conectar Power BI">
            <ol>
              <li class="step">
                <div>
                  <h3>Crea un token</h3>
                  @if (facade.revealed(); as created) {
                    <div class="secret" data-testid="secret-box" role="group" aria-label="Token nuevo">
                      <strong>No se volverá a mostrar. Cópialo ahora.</strong>
                      <input class="input" readonly data-testid="secret" [value]="created.secret" aria-label="Secreto del token nuevo" (focus)="select($event)" />
                      <div class="row">
                        <button type="button" class="btn btn-primary" data-testid="copy-secret" (click)="copy('secret', created.secret)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.copy" /></svg>Copiar token</button>
                        <button type="button" class="btn btn-secondary" data-testid="dismiss-secret" (click)="facade.dismissSecret()">Ya lo guardé</button>
                      </div>
                    </div>
                  } @else if (facade.canManage()) {
                    <p>Identifica a quién o qué lo usará; Power BI lo enviará en cada extracción.</p>
                    <form [formGroup]="form" (ngSubmit)="create()" class="row" data-testid="create-form">
                      <input class="input" formControlName="name" maxlength="60" autocomplete="off" placeholder="Ej.: Tablero comercial" aria-label="Nombre del token" data-testid="token-name" />
                      <select class="input" formControlName="days" aria-label="Vigencia del token" data-testid="token-days">
                        @for (o of validity; track o.days) { <option [ngValue]="o.days">{{ o.label }}</option> }
                      </select>
                      <button type="submit" class="btn btn-primary" data-testid="create-token" [disabled]="facade.creating()" [attr.aria-busy]="facade.creating()">{{ facade.creating() ? 'Creando…' : 'Crear token' }}</button>
                    </form>
                    @if (form.controls.name.touched && form.controls.name.invalid) { <p class="field-err" role="alert">El nombre debe tener entre 3 y 60 caracteres.</p> }
                    @if (facade.createError(); as error) { <p class="field-err" role="alert" data-testid="create-error">{{ error.message }}</p> }
                  } @else {
                    <p data-testid="read-only-hint">Solo un administrador de tu empresa puede crear tokens. Pídele uno y continúa con el paso 2.</p>
                  }
                </div>
              </li>
              <li class="step">
                <div>
                  <h3>Copia el script de Power BI</h3>
                  <p>En Power BI Desktop: Obtener datos, Consulta en blanco, Editor avanzado. Pega el script y cambia <code>{{ placeholder }}</code> por tu token.</p>
                  <div class="row">
                    <select class="input" aria-label="Conjunto de datos del script" data-testid="script-dataset" (change)="dataset.set(value($event))">
                      @for (d of datasets(); track d.key) { <option [value]="d.key" [selected]="d.key === currentDataset()">{{ d.name }}</option> }
                    </select>
                    <button type="button" class="btn btn-primary" data-testid="copy-script" [disabled]="!script()" (click)="copy('script', script() ?? '')"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.copy" /></svg>Copiar script</button>
                    <button type="button" class="btn btn-ghost" data-testid="view-script" [disabled]="!script()" (click)="scriptOpen.set(true)">Ver script</button>
                  </div>
                </div>
              </li>
              <li class="step">
                <div>
                  <h3>Programa la actualización</h3>
                  <p>En el servicio de Power BI: conjunto de datos, Configuración, Credenciales de origen de datos: autenticación <strong>Anónima</strong> (el token ya va en el script). Luego activa la actualización programada.</p>
                </div>
              </li>
            </ol>
            <p class="live" role="status" aria-live="polite" data-testid="copy-live">{{ copiedText() }}</p>
          </section>

          <p class="alert alert-warning privacy" data-testid="privacy">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.info" /></svg>
            <span><strong>{{ privacyTitle }}.</strong> {{ privacy }}</span>
          </p>
        </div>

        <div class="col">
          <section class="card" aria-labelledby="bi-tokens-title"><app-bi-token-table /></section>
          <section class="card"><app-bi-dataset-list /></section>
        </div>
      </div>
    </app-resource-state>

    <app-bi-dialog title="Script de Power Query M" idBase="bi-script" [(open)]="scriptOpen">
      <pre data-testid="script-text" tabindex="0" aria-label="Script de Power Query M">{{ script() }}</pre>
    </app-bi-dialog>
  `,
})
export class BiConnectionComponent {
  protected readonly facade = inject(PlatformBiFacade);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly icons = ICONS;
  protected readonly validity = VALIDITY_OPTIONS;
  protected readonly placeholder = TOKEN_PLACEHOLDER;
  protected readonly privacy = PRIVACY_NOTE;
  protected readonly privacyTitle = PRIVACY_TITLE;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
    days: [365 as number],
  });

  protected readonly dataset = signal('');
  protected readonly scriptOpen = signal(false);
  private readonly copied = signal<Copied>(null);
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly datasets = computed(() => this.facade.catalog.data()?.datasets ?? []);
  protected readonly currentDataset = computed(() => this.dataset() || this.datasets()[0]?.key || '');
  protected readonly script = computed(() => this.facade.scriptFor(this.currentDataset()));
  protected readonly statusTitle = computed(() => {
    switch (this.facade.feedState()) {
      case 'pulling': return 'Power BI está extrayendo datos';
      case 'waiting': return 'Listo: falta la primera extracción';
      default: return 'Falta crear un token';
    }
  });
  protected readonly statusDetail = computed(() => {
    const last = this.facade.lastPulled();

    switch (this.facade.feedState()) {
      case 'pulling': return `Última extracción: ${dateTimeText(last)}.`;
      case 'waiting': return 'Hay un token activo que aún no se ha usado. Pega el script en Power BI y actualiza.';
      default: return this.facade.canManage() ? 'Crea un token en el paso 1 para habilitar el feed.' : 'Un administrador de tu empresa debe crear un token.';
    }
  });
  protected readonly copiedText = computed(() => {
    switch (this.copied()) {
      case 'secret': return 'Token copiado al portapapeles.';
      case 'script': return 'Script copiado al portapapeles.';
      case 'url': return 'Dirección copiada al portapapeles.';
      default: return '';
    }
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
    });
  }

  protected create(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid) return;

    const { name, days } = this.form.getRawValue();

    this.facade.create({ name: name.trim(), expiresInDays: days });
    this.form.controls.name.reset('');
  }

  protected async copy(what: Exclude<Copied, null>, text: string): Promise<void> {
    const ok = await copyText(text);

    this.copied.set(ok ? what : null);

    if (this.copiedTimer) clearTimeout(this.copiedTimer);

    this.copiedTimer = setTimeout(() => this.copied.set(null), 2500);
  }

  protected select(event: Event): void {
    (event.target as HTMLInputElement).select();
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }
}
