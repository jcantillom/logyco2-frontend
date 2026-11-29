import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output } from '@angular/core';

/** Una pestaña: `id` estable (para los ids de ARIA) y su rótulo. */
export interface TabItem {
  readonly id: string;
  readonly label: string;
}

/**
 * Franja de pestañas accesible (patrón WAI-ARIA «tabs», activación automática): `role="tablist"`, tabulación solo sobre la pestaña activa y flechas,
 * Inicio y Fin para moverse. No recorta: los rótulos pasan a otra línea y, en un contenedor angosto (consulta de contenedor), la franja se
 * convierte en un selector nativo con el mismo rótulo accesible. El panel lo dibuja quien la usa con `role="tabpanel"`, `id="<idBase>-panel"` y
 * `aria-labelledby="<idBase>-tab-<id>"`.
 */
@Component({
  selector: 'app-tab-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; container-type: inline-size; }
      .strip { display: flex; flex-wrap: wrap; gap: 2px 18px; border-bottom: 1px solid var(--c-bd); }
      .tab { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 36px; margin: 0 0 -1px; padding: 0 2px; border-bottom: 3px solid transparent; font-size: 0.9rem; font-weight: 700; color: var(--c-text2); cursor: pointer; white-space: nowrap; }
      .tab:hover { color: var(--c-head); }
      .tab[aria-selected='true'] { border-bottom-color: var(--c-primary); color: var(--c-accent); }
      .tab:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 6px; }
      .pick { display: none; width: 100%; min-height: 36px; padding: 0 10px; border: 1px solid var(--c-bd); border-radius: 9px; background: var(--c-sf); font: inherit; font-size: 0.9rem; font-weight: 700; color: var(--c-head); }
      @container (max-width: 520px) {
        .strip { display: none; }
        .pick { display: block; }
      }
    `,
  ],
  template: `
    <div class="strip" role="tablist" [attr.aria-label]="ariaLabel()">
      @for (t of tabs(); track t.id) {
        <button type="button" class="tab" role="tab" [id]="idBase() + '-tab-' + t.id" [attr.aria-controls]="idBase() + '-panel'" [attr.aria-selected]="t.id === selected()" [attr.tabindex]="t.id === selected() ? 0 : -1" [attr.data-testid]="'tab-' + t.id" (click)="pick(t.id)" (keydown)="onKey($event)">{{ t.label }}</button>
      }
    </div>
    <select class="pick" [attr.aria-label]="ariaLabel()" data-testid="tab-select" (change)="onSelect($event)">
      @for (t of tabs(); track t.id) { <option [value]="t.id" [selected]="t.id === selected()">{{ t.label }}</option> }
    </select>
  `,
})
export class TabStripComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly tabs = input.required<readonly TabItem[]>();
  readonly selected = input.required<string>();
  readonly ariaLabel = input.required<string>();
  /** Prefijo de los ids de las pestañas y del panel (único en la pantalla). */
  readonly idBase = input('tabs');
  readonly selectedChange = output<string>();

  protected readonly ids = computed(() => this.tabs().map((t) => t.id));

  protected pick(id: string): void {
    if (id !== this.selected()) this.selectedChange.emit(id);
  }

  protected onSelect(event: Event): void {
    this.pick((event.target as HTMLSelectElement).value);
  }

  protected onKey(event: KeyboardEvent): void {
    const ids = this.ids();
    const at = ids.indexOf(this.selected());
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (at + 1) % ids.length
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (at - 1 + ids.length) % ids.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? ids.length - 1
      : -1;

    if (next < 0) return;

    event.preventDefault();
    this.pick(ids[next]);
    // La pestaña nueva recibe el foco cuando Angular actualiza su tabindex.
    queueMicrotask(() => this.host.querySelector<HTMLElement>(`#${CSS.escape(this.idBase() + '-tab-' + ids[next])}`)?.focus());
  }
}
