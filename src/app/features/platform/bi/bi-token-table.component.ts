import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ConfirmService } from '../../../core/notifications/confirm.service';
import { BiToken, BiTokenStatus } from '../../../domain/models/analytics-bi';
import { PlatformBiFacade } from './platform-bi.facade';
import { TOKEN_STATUS_TEXT, dateText, dateTimeText } from '../../analytics-bi/analytics-bi.view';
import { BiDialogComponent } from './bi-dialog.component';

/** Cuántos tokens caben a la vista sin hacer scroll; el resto se ve en un diálogo («Ver todos»). */
const VISIBLE_TOKENS = 4;

/** Tabla de tokens del feed: nombre, prefijo, fechas, última extracción y estado (con texto, no solo color); revocar con confirmación solo con `bi:manage`. */
@Component({
  selector: 'app-bi-token-table',
  imports: [BiDialogComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
      h2 { margin: 0; font-size: 1rem; color: var(--c-head); }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      th { padding: 4px 8px; text-align: left; font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 700; color: var(--c-text2); white-space: nowrap; border-bottom: 1px solid var(--c-bd); }
      td { padding: 6px 8px; border-bottom: 1px solid var(--c-bd); vertical-align: middle; font-variant-numeric: tabular-nums; }
      tbody tr:last-child td { border-bottom: 0; }
      .name { max-width: 15ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; color: var(--c-head); }
      code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
      .st { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border-radius: 999px; font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 700; white-space: nowrap; }
      .st::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .st.active { background: var(--c-success-bg); color: var(--c-success); }
      .st.expired { background: var(--c-warning-bg); color: var(--c-warning); }
      .st.revoked { background: var(--c-s3); color: var(--c-text2); }
      .btn { min-height: 30px; padding: 0 10px; }
      .none { margin: 8px 0 0; color: var(--c-text2); font-size: 0.86rem; }
      .scroll { overflow-x: auto; }
    `,
  ],
  template: `
    <div class="head">
      <h2 id="bi-tokens-title">Tokens de acceso</h2>
      @if (hidden() > 0) { <button type="button" class="btn btn-ghost" data-testid="all-tokens" (click)="allOpen.set(true)">Ver los {{ tokens().length }}</button> }
    </div>
    @if (tokens().length === 0) {
      <p class="none" data-testid="no-tokens">Aún no hay tokens. {{ facade.canManage() ? 'Crea el primero en el paso 1.' : 'Un administrador de tu empresa puede crearlos.' }}</p>
    } @else {
      <ng-container [ngTemplateOutlet]="table" [ngTemplateOutletContext]="{ rows: visible() }" />
    }
    <app-bi-dialog title="Todos los tokens" idBase="bi-all-tokens" [(open)]="allOpen">
      <ng-container [ngTemplateOutlet]="table" [ngTemplateOutletContext]="{ rows: tokens() }" />
    </app-bi-dialog>

    <ng-template #table let-rows="rows">
      <div class="scroll">
        <table aria-labelledby="bi-tokens-title" data-testid="tokens">
          <thead>
            <tr><th scope="col">Nombre</th><th scope="col">Token</th><th scope="col">Vence</th><th scope="col">Última extracción</th><th scope="col">Estado</th>@if (facade.canManage()) { <th scope="col"><span class="sr-only">Acciones</span></th> }</tr>
          </thead>
          <tbody>
            @for (t of rows; track t.id) {
              <tr [attr.data-testid]="'token-' + t.id">
                <td class="name" [attr.title]="t.name">{{ t.name }}</td>
                <td><code>{{ t.prefix }}…</code></td>
                <td [attr.title]="'Creado el ' + date(t.createdAt)">{{ date(t.expiresAt) }}</td>
                <td [attr.title]="t.useCount + ' extracciones'">{{ t.lastUsedAt ? dateTime(t.lastUsedAt) : 'Sin usar' }}</td>
                <td><span [class]="'st ' + t.status">{{ statusText(t.status) }}</span></td>
                @if (facade.canManage()) {
                  <td>
                    @if (t.status === 'active') {
                      <button type="button" class="btn btn-danger-soft" [attr.data-testid]="'revoke-' + t.id" [disabled]="facade.revoking() !== null" [attr.aria-label]="'Revocar el token ' + t.name" (click)="revoke(t)">Revocar</button>
                    }
                  </td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    </ng-template>
  `,
})
export class BiTokenTableComponent {
  protected readonly facade = inject(PlatformBiFacade);
  private readonly confirm = inject(ConfirmService);

  protected readonly statusText = (status: BiTokenStatus): string => TOKEN_STATUS_TEXT[status];
  protected readonly allOpen = signal(false);
  /** Activos primero (lo útil), luego por fecha de creación descendente. */
  protected readonly tokens = computed<readonly BiToken[]>(() =>
    [...(this.facade.tokens.data() ?? [])].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.createdAt.localeCompare(a.createdAt)),
  );
  protected readonly visible = computed(() => this.tokens().slice(0, VISIBLE_TOKENS));
  protected readonly hidden = computed(() => Math.max(0, this.tokens().length - VISIBLE_TOKENS));

  protected readonly date = dateText;
  protected readonly dateTime = dateTimeText;

  protected async revoke(token: BiToken): Promise<void> {
    const accepted = await this.confirm.confirm({
      title: 'Revocar token',
      message: `«${token.name}» dejará de funcionar de inmediato: la actualización programada de Power BI que lo use fallará hasta que configures un token nuevo. Esta acción no se puede deshacer.`,
      confirmLabel: 'Revocar',
      danger: true,
    });

    if (accepted) this.facade.revoke(token);
  }
}
