import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, output, viewChild } from '@angular/core';
import { RouteSuggestion } from '../../domain/models/frequent-routes';
import { FrequentRoutesFacade, RouteEdit, suggestionKey } from './frequent-routes.facade';
import { ROUTE_KM_HELP, ROUTE_SOURCE_LABELS, routeKmLabel } from './frequent-routes.view';
import { shortDay } from './trip-logbook.view';

/**
 * «Gestionar rutas»: las rutas frecuentes de la empresa en un diálogo que cabe sin scroll (filas por página según el alto de la ventana).
 * Buscar, marcar favorita, editar nombre y km, borrar con confirmación en la misma fila y guardar las sugeridas con un clic (sin km). Estado en `FrequentRoutesFacade`.
 */
@Component({
  selector: 'app-routes-manager',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      dialog.routes { width: min(640px, calc(100vw - var(--dlg-left, 0px) - 32px)); padding: 0; border-radius: 16px; background: var(--c-sf); }
      .hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 14px 18px 0; }
      h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      h2:focus { outline: none; }
      .body { display: grid; gap: 8px; padding: 8px 18px 10px; }
      .rtabs { display: flex; gap: 4px; border-bottom: 1px solid var(--c-bd); }
      .rtab { padding: 6px 12px; border: 0; border-bottom: 2px solid transparent; background: none; font: inherit; font-size: 0.86rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .rtab[aria-selected='true'] { border-bottom-color: var(--c-primary); color: var(--c-head); }
      .search { width: 100%; box-sizing: border-box; min-height: 34px; }
      .list { display: grid; grid-auto-rows: 46px; margin: 0; padding: 0; list-style: none; min-height: calc(var(--rows) * 46px); align-content: start; }
      li { display: grid; grid-template-columns: 2rem minmax(0, 1fr) auto; align-items: center; gap: 8px; min-width: 0; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); font-size: 0.84rem; }
      li.sug { grid-template-columns: minmax(0, 1fr) auto; }
      li.edit { grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.7fr) auto auto; }
      .nm { display: grid; min-width: 0; }
      .nm b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c-head); }
      .nm small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.72rem; color: var(--c-mu); }
      .star { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: none; font-size: 1.05rem; color: var(--c-mu); cursor: pointer; }
      .star[aria-pressed='true'] { color: var(--c-dot-warning); }
      .star:hover:not(:disabled) { background: var(--c-s3); }
      .acts { display: inline-flex; align-items: center; gap: 10px; }
      .link { padding: 0; border: 0; background: none; font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; }
      .link.danger { color: var(--c-danger); }
      .input { min-height: 30px; padding-block: 2px; font-size: 0.82rem; }
      .seg { display: inline-flex; margin: 0; padding: 0; border: 1px solid var(--c-bd); border-radius: 8px; overflow: hidden; }
      .seg label { display: inline-flex; align-items: center; min-height: 28px; padding: 0 8px; font-size: 0.74rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .seg label.on { background: var(--c-primary); color: var(--c-on-primary, var(--c-sf)); }
      .seg input { position: absolute; opacity: 0; pointer-events: none; }
      .seg label:focus-within { outline: 2px solid var(--c-primary); outline-offset: -2px; }
      .help { margin: 0; font-size: 0.74rem; color: var(--c-mu); }
      .confirm { grid-column: 2 / -1; display: flex; align-items: center; gap: 10px; color: var(--c-head); }
      .empty { margin: 0; padding: 10px 2px; font-size: 0.86rem; line-height: 1.45; color: var(--c-text2); }
      .note { margin: 0; padding: 6px 9px; border-radius: 8px; background: var(--c-warning-bg); color: var(--c-warning); font-size: 0.8rem; }
      .alert { margin: 0; padding: 6px 9px; font-size: 0.82rem; }
      .foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 18px; border-top: 1px solid var(--c-bd); background: var(--c-s2); border-radius: 0 0 16px 16px; font-size: 0.78rem; color: var(--c-text2); }
      .foot .btn { min-height: 30px; padding: 0 12px; font-size: 0.82rem; }
      .pg { display: inline-flex; align-items: center; gap: 8px; }
      @media (max-height: 700px) { .list { grid-auto-rows: 42px; min-height: calc(var(--rows) * 42px); } }
    `,
  ],
  template: `
    <dialog #dialog class="dialog routes" aria-labelledby="rt-title" data-testid="routes-dialog" (cancel)="onCancel($event)" (close)="closed.emit()">
      <div class="hd">
        <h2 id="rt-title" tabindex="-1" #title>Rutas frecuentes</h2>
        <button type="button" class="btn btn-ghost btn-sm" data-testid="routes-close" (click)="close()">Cerrar</button>
      </div>
      <div class="body" [style.--rows]="facade.pageSize()">
        <div class="rtabs" role="tablist" aria-label="Rutas">
          <button type="button" class="rtab" role="tab" id="rt-tab-mine" aria-controls="rt-panel" [attr.aria-selected]="facade.tab() === 'mine'" data-testid="tab-mine" (click)="facade.setTab('mine')">Mis rutas{{ facade.all.data() ? ' (' + facade.total() + ')' : '' }}</button>
          <button type="button" class="rtab" role="tab" id="rt-tab-suggested" aria-controls="rt-panel" [attr.aria-selected]="facade.tab() === 'suggested'" data-testid="tab-suggested" (click)="facade.setTab('suggested')">Sugeridas</button>
        </div>

        <div id="rt-panel" role="tabpanel" [attr.aria-labelledby]="'rt-tab-' + facade.tab()" class="panel">
          @if (facade.tab() === 'mine') {
            @if (facade.limitReached()) { <p class="note" role="note" data-testid="routes-limit">Llegó al máximo de {{ facade.maxRoutes() }} rutas. Elimina alguna para guardar otra.</p> }
            @if (facade.empty()) {
              <p class="empty" data-testid="routes-empty">Aún no tienes rutas frecuentes. Guarda las que repites (por ejemplo, Bogotá → Medellín) y regístralas luego con un clic desde «Registrar viaje»; en «Sugeridas» están las que más recorres.</p>
            } @else {
              <input class="input search" type="search" autocomplete="off" placeholder="Buscar por nombre, origen o destino" aria-label="Buscar rutas" data-testid="routes-search" [value]="facade.query()" (input)="facade.setQuery(read($event))" />
              <ul class="list" aria-label="Rutas frecuentes de la empresa">
                @for (route of facade.pageRoutes(); track route.id) {
                  @if (facade.editing(); as edit) {
                    @if (edit.id === route.id) {
                      <li class="edit" data-testid="route-edit">
                        <input class="input" type="text" maxlength="120" aria-label="Nombre de la ruta" [value]="edit.name" data-testid="edit-name" (input)="facade.changeEdit({ name: read($event) })" (keydown.enter)="facade.saveEdit()" />
                        <input class="input" type="text" inputmode="decimal" autocomplete="off" placeholder="Km (opcional)" aria-label="Km declarados (opcional)" aria-describedby="rt-km-help" [value]="edit.km" data-testid="edit-km" (input)="facade.changeEdit({ km: read($event) })" (keydown.enter)="facade.saveEdit()" />
                        <span class="acts">
                          @if (edit.km.trim()) {
                            <fieldset class="seg" aria-label="Origen de la distancia" data-testid="edit-source">
                              @for (source of sources; track source) {
                                <label [class.on]="edit.source === source"><input type="radio" name="rt-source" [value]="source" [checked]="edit.source === source" (change)="facade.changeEdit({ source: source })" />{{ sourceLabels[source] }}</label>
                              }
                            </fieldset>
                          }
                        </span>
                        <span class="acts">
                          <button type="button" class="link" data-testid="edit-save" [disabled]="facade.busyKey() === route.id" (click)="facade.saveEdit()">Guardar</button>
                          <button type="button" class="link" data-testid="edit-cancel" (click)="facade.cancelEdit()">Cancelar</button>
                        </span>
                      </li>
                    } @else { <ng-container *ngTemplateOutlet="row; context: { $implicit: route }" /> }
                  } @else { <ng-container *ngTemplateOutlet="row; context: { $implicit: route }" /> }
                }
              </ul>
              @if (facade.editing()) { <p class="help" id="rt-km-help" data-testid="routes-km-help">{{ kmHelp }}</p> }
              @if (facade.all.status() === 'ready' && facade.routes().length === 0) { <p class="empty" data-testid="routes-none">No hay rutas con ese texto.</p> }
            }
          } @else {
            @if (facade.suggestions.status() === 'error') { <p class="alert alert-danger" role="alert">{{ facade.suggestions.error()?.message }}</p> }
            @else if (facade.suggestions.status() === 'ready' && (facade.suggestions.data() ?? []).length === 0) {
              <p class="empty" data-testid="suggestions-empty">Todavía no hay sugeridas: aparecen aquí los pares de municipios que más recorre y aún no son ruta.</p>
            }
            <ul class="list" aria-label="Rutas sugeridas">
              @for (s of facade.suggestions.data() ?? []; track key(s)) {
                <li class="sug" data-testid="suggestion">
                  <span class="nm"><b>{{ s.origin.label }} → {{ s.destination.label }}</b><small>{{ s.uses }} {{ s.uses === 1 ? 'viaje' : 'viajes' }}@if (s.lastUsed) { · último {{ day(s) }} }</small></span>
                  <button type="button" class="link" data-testid="suggestion-save" [attr.aria-label]="'Guardar como ruta ' + s.origin.label + ' a ' + s.destination.label" [disabled]="facade.busyKey() === key(s) || facade.limitReached()" (click)="facade.saveSuggestion(s)">Guardar como ruta</button>
                </li>
              }
            </ul>
          }
          @if (facade.error(); as e) { <p class="alert alert-danger" role="alert" data-testid="routes-error">{{ e.message }}</p> }
        </div>
      </div>
      @if (facade.tab() === 'mine' && !facade.empty()) {
        <div class="foot">
          <span data-testid="routes-range" aria-live="polite">{{ range() }}</span>
          <span class="pg">
            <button type="button" class="btn btn-ghost" data-testid="routes-prev" [disabled]="facade.page() === 0" (click)="facade.goToPage(facade.page() - 1)">Anterior</button>
            <button type="button" class="btn btn-ghost" data-testid="routes-next" [disabled]="facade.page() >= facade.pageCount() - 1" (click)="facade.goToPage(facade.page() + 1)">Siguiente</button>
          </span>
        </div>
      }
    </dialog>
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="routes-live">{{ facade.announcement() }}</span>

    <ng-template #row let-route>
      <li data-testid="route-row">
        <button type="button" class="star" [attr.aria-pressed]="route.favourite" [attr.aria-label]="(route.favourite ? 'Quitar de favoritas ' : 'Marcar como favorita ') + route.name" data-testid="route-favourite" [disabled]="facade.busyKey() === route.id" (click)="facade.toggleFavourite(route)">{{ route.favourite ? '★' : '☆' }}</button>
        <span class="nm"><b [attr.title]="route.name">{{ route.name }}</b><small>{{ route.origin.label }} → {{ route.destination.label }} · {{ route.usesCount }} {{ route.usesCount === 1 ? 'uso' : 'usos' }}@if (kmLabel(route); as km) { · {{ km }} }</small></span>
        @if (facade.confirmingId() === route.id) {
          <span class="confirm" role="group" [attr.aria-label]="'Confirmar eliminar ' + route.name">
            <span>¿Eliminar esta ruta?</span>
            <button type="button" class="link danger" data-testid="route-confirm-delete" [disabled]="facade.busyKey() === route.id" (click)="facade.confirmRemove(route.id)">Sí, eliminar</button>
            <button type="button" class="link" data-testid="route-cancel-delete" (click)="facade.cancelRemove()">Cancelar</button>
          </span>
        } @else {
          <span class="acts">
            <button type="button" class="link" [attr.aria-label]="'Editar ' + route.name" data-testid="route-edit-open" (click)="facade.startEdit(route)">Editar</button>
            <button type="button" class="link danger" [attr.aria-label]="'Eliminar ' + route.name" data-testid="route-delete" (click)="facade.askRemove(route.id)">Eliminar</button>
          </span>
        }
      </li>
    </ng-template>
  `,
})
export class RoutesManagerComponent {
  protected readonly facade = inject(FrequentRoutesFacade);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  /** El diálogo se cerró (botón, Escape): la pantalla devuelve el foco. */
  readonly closed = output<void>();

  protected readonly sources: readonly RouteEdit['source'][] = ['USER', 'ODOMETER'];
  protected readonly sourceLabels = ROUTE_SOURCE_LABELS;
  protected readonly kmHelp = ROUTE_KM_HELP;
  protected readonly kmLabel = routeKmLabel;
  protected readonly key = suggestionKey;

  constructor() {
    afterNextRender(() => {
      const element = this.dialog().nativeElement;

      if (!element.open) element.showModal();

      this.title().nativeElement.focus();
    });
  }

  protected read(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected day(suggestion: RouteSuggestion): string {
    return shortDay(suggestion.lastUsed);
  }

  protected range(): string {
    const [total, size] = [this.facade.routes().length, this.facade.pageSize()];
    const start = Math.min(this.facade.page(), this.facade.pageCount() - 1) * size;

    return total === 0 ? '' : `Rutas ${start + 1}–${Math.min(total, start + size)} de ${total}`;
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  /** Escape no interrumpe un guardado en curso. */
  protected onCancel(event: Event): void {
    if (this.facade.busyKey()) event.preventDefault();
  }
}
