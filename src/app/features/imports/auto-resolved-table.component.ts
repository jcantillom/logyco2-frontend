import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { PossibleDuplicate } from '../../domain/models/duplicates';
import { AutoResolvedDetailComponent } from './auto-resolved-detail.component';
import { autoResolvedRow } from './duplicates.view';

/** Cuántas etiquetas de «Qué difiere» se muestran en la fila; el resto se resume en «+N» y se ve en el detalle. */
const MAX_CHIPS = 2;

/**
 * «Resueltos automáticamente»: una fila por viaje repetido que el sistema resolvió solo (el que cuenta, el repetido que no suma, qué difiere y el archivo).
 * Solo lectura, sin acciones de decisión. Cada fila tiene alto fijo (todo en una línea, con puntos suspensivos y `title`) para que la pantalla calcule
 * cuántas caben sin scroll; el detalle de un viaje (los dos registros, datos del vehículo y nota de combustible) se abre a pedido en un diálogo.
 */
@Component({
  selector: 'app-auto-resolved-table',
  imports: [AutoResolvedDetailComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.86rem; }
      th, td { padding: 0 8px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      thead th { height: 34px; border-bottom: 1px solid var(--c-bd); background: var(--c-s2); font-size: 0.76rem; font-weight: 700; color: var(--c-text2); }
      tbody td { height: 38px; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); color: var(--c-head); font-variant-numeric: tabular-nums; }
      tbody tr:hover > * { background: var(--c-row-hover); }
      .c-counted { width: 33%; }
      .c-repeated { width: 17%; }
      .c-diff { width: 22%; }
      .c-act { width: 132px; text-align: right; padding-right: 12px; overflow: visible; }
      .chips { display: flex; align-items: center; gap: 4px; min-width: 0; }
      .chips .badge { flex: none; padding: 1px 8px; font-size: 0.74rem; }
      .none { color: var(--c-mu); }
      .detail { min-height: 30px; padding: 0 12px; }
      .detail:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      @media (max-width: 900px) { .c-repeated, th.c-repeated { display: none; } .c-counted { width: 44%; } }
    `,
  ],
  template: `
    <table class="list" data-testid="auto-table">
      <caption class="sr-only">Viajes repetidos que el sistema resolvió solo: cuál cuenta, cuál no y qué difiere</caption>
      <thead>
        <tr>
          <th scope="col" class="c-counted">Viaje que cuenta</th>
          <th scope="col" class="c-repeated" title="El viaje repetido no suma a tus emisiones">Viaje repetido (no cuenta)</th>
          <th scope="col" class="c-diff">Qué difiere</th>
          <th scope="col" class="c-file">Archivo</th>
          <th scope="col" class="c-act"><span class="sr-only">Detalle</span></th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.view.id) {
          <tr data-testid="auto-row">
            <td class="c-counted" [attr.title]="row.view.counted" data-testid="auto-counted">{{ row.view.counted }}</td>
            <td class="c-repeated" data-testid="auto-repeated">{{ row.view.repeated }}</td>
            <td class="c-diff" data-testid="auto-diff">
              @if (row.view.chips.length === 0 && !row.view.hasNote) {
                <span class="none">Sin diferencias</span>
              } @else {
                <span class="chips">
                  @for (chip of row.view.chips.slice(0, maxChips); track chip) { <span class="badge badge-neutral" data-testid="auto-chip">{{ chip }}</span> }
                  @if (row.view.chips.length > maxChips) { <span class="badge badge-neutral" data-testid="auto-chip-more" [attr.title]="row.view.chips.slice(maxChips).join(', ')">+{{ row.view.chips.length - maxChips }}</span> }
                  @if (row.view.hasNote) { <span class="badge badge-warning" data-testid="auto-note-chip" title="Hay una nota sobre el combustible; se explica en el detalle">Nota</span> }
                </span>
              }
            </td>
            <td class="c-file" [attr.title]="row.view.fileTitle" data-testid="auto-file">{{ row.view.file }}</td>
            <td class="c-act">
              <button type="button" class="btn btn-ghost btn-sm detail" [attr.data-row-id]="row.view.id" data-testid="auto-open" [attr.aria-label]="'Ver detalle del viaje repetido: ' + row.view.counted" (click)="open(row.item)">Ver detalle</button>
            </td>
          </tr>
        }
      </tbody>
    </table>

    @if (selected(); as item) {
      <app-auto-resolved-detail [item]="item" (closed)="close()" />
    }
  `,
})
export class AutoResolvedTableComponent {
  readonly items = input.required<readonly PossibleDuplicate[]>();

  protected readonly maxChips = MAX_CHIPS;
  protected readonly selected = signal<PossibleDuplicate | null>(null);
  protected readonly rows = computed(() => this.items().map((item) => ({ item, view: autoResolvedRow(item) })));

  protected open(item: PossibleDuplicate): void {
    this.selected.set(item);
  }

  /** Al cerrar el detalle el foco vuelve al botón de su fila (si la lista se renovó y ya no está, no hace nada). */
  protected close(): void {
    const id = this.selected()?.id;

    this.selected.set(null);
    queueMicrotask(() => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)?.focus());
  }
}
