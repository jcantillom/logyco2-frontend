import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BiDataset } from '../../../domain/models/analytics-bi';
import { PlatformBiFacade } from './platform-bi.facade';
import { dateText } from '../../analytics-bi/analytics-bi.view';
import { BiDialogComponent } from './bi-dialog.component';

/** Catálogo de conjuntos del feed: nombre, descripción, filas y frescura; el diccionario de columnas se abre en un diálogo. */
@Component({
  selector: 'app-bi-dataset-list',
  imports: [BiDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      h2 { margin: 0 0 4px; font-size: 1rem; color: var(--c-head); }
      ul { display: grid; margin: 0; padding: 0; list-style: none; }
      li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid var(--c-bd); }
      li:last-child { border-bottom: 0; }
      .txt { min-width: 0; line-height: 1.25; }
      .txt strong { display: block; font-size: 0.86rem; color: var(--c-head); }
      .txt span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: max(var(--fs-floor, 0rem), 0.76rem); color: var(--c-text2); }
      .rows { font-size: 0.82rem; font-weight: 650; font-variant-numeric: tabular-nums; color: var(--c-head); white-space: nowrap; }
      .btn { min-height: 30px; padding: 0 10px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
      th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--c-bd); vertical-align: top; }
      th { font-size: max(var(--fs-floor, 0rem), 0.72rem); color: var(--c-text2); }
      td code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; color: var(--c-head); }
      .meta { margin: 0; color: var(--c-text2); font-size: 0.84rem; }
    `,
  ],
  template: `
    <h2>Conjuntos de datos</h2>
    <ul data-testid="datasets">
      @for (d of datasets(); track d.key) {
        <li [attr.data-testid]="'dataset-' + d.key">
          <div class="txt"><strong>{{ d.name }}</strong><span [attr.title]="d.description">{{ d.description }}</span></div>
          <span class="rows" [attr.title]="'Último cambio: ' + date(d.lastDataChange)">{{ number(d.rows) }} filas</span>
          <button type="button" class="btn btn-ghost" [attr.data-testid]="'columns-' + d.key" [attr.aria-label]="'Ver las columnas de ' + d.name" (click)="selected.set(d); open.set(true)">Columnas</button>
        </li>
      }
    </ul>
    <app-bi-dialog [title]="'Columnas de «' + (selected()?.name ?? '') + '»'" idBase="bi-columns" [(open)]="open">
      @if (selected(); as d) {
        <p class="meta">{{ d.description }} Nombre del conjunto en el feed: <code>{{ d.key }}</code>.</p>
        <table data-testid="columns">
          <thead><tr><th scope="col">Columna</th><th scope="col">Tipo</th><th scope="col">Qué significa</th></tr></thead>
          <tbody>
            @for (c of d.columns; track c.name) { <tr><td><code>{{ c.name }}</code></td><td>{{ c.type }}</td><td>{{ c.description }}</td></tr> }
          </tbody>
        </table>
      }
    </app-bi-dialog>
  `,
})
export class BiDatasetListComponent {
  private readonly facade = inject(PlatformBiFacade);

  protected readonly datasets = computed(() => this.facade.catalog.data()?.datasets ?? []);
  protected readonly selected = signal<BiDataset | null>(null);
  protected readonly open = signal(false);
  protected readonly date = dateText;
  protected readonly number = (value: number): string => new Intl.NumberFormat('es-CO').format(value);
}
