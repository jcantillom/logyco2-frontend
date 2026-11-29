import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ICONS, REDUCTION_STYLES } from './reduction.styles';
import { QualityNote } from './reduction.view';

/**
 * Avisos del plan y de la calidad del dato: texto corto, icono + etiqueta de tono (el color nunca es el único canal) y atajo a donde se resuelve.
 * Muestra hasta `limit` y dice cuántos quedan. Presentacional.
 */
@Component({
  selector: 'app-reduction-notes',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [REDUCTION_STYLES, `:host { display: block; min-width: 0; } .more { margin: 4px 0 0; }`],
  template: `
    @if (shown().length > 0) {
      <ul class="notes" [attr.aria-label]="ariaLabel()">
        @for (note of shown(); track note.id) {
          <li class="note" [class.warn]="note.tone === 'warn'" [attr.data-testid]="'note-' + note.id">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="note.tone === 'warn' ? icons.warn : icons.info" /></svg>
            <span><span class="sr-only">{{ note.tone === 'warn' ? 'Atención: ' : 'Aviso: ' }}</span>{{ note.text }}</span>
            @if (note.link; as link) { <a [routerLink]="link.to">{{ link.label }}</a> }
          </li>
        }
      </ul>
      @if (hidden() > 0) { <p class="small muted more" data-testid="notes-more">{{ hidden() === 1 ? 'Hay 1 aviso más.' : 'Hay ' + hidden() + ' avisos más.' }}</p> }
    }
  `,
})
export class ReductionNotesComponent {
  readonly notes = input.required<readonly QualityNote[]>();
  readonly limit = input(Number.POSITIVE_INFINITY);
  readonly ariaLabel = input('Avisos del plan');

  protected readonly icons = ICONS;
  protected readonly shown = computed(() => this.notes().slice(0, this.limit()));
  protected readonly hidden = computed(() => Math.max(0, this.notes().length - this.shown().length));
}
