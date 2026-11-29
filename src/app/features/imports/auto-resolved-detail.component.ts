import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, input, output, viewChild } from '@angular/core';
import { PossibleDuplicate } from '../../domain/models/duplicates';
import { autoResolvedSentence, comparisonFields, qualityNoteLines, tripDateText, vehicleDifferenceViews } from './duplicates.view';

/**
 * Detalle de un viaje repetido que el sistema resolvió solo, a pedido desde la tabla: los dos registros lado a lado (el que cuenta y el repetido, que no suma),
 * lo que difiere marcado con «≠» y texto (no solo con color), los datos distintos del vehículo y la nota de combustible. Solo lectura: no hay nada que decidir.
 */
@Component({
  selector: 'app-auto-resolved-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      dialog.dialog { width: min(640px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100dvh - 32px); }
      .dialog-body { gap: 10px; padding: 18px 22px; }
      h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      p { margin: 0; color: var(--c-text2); font-size: 0.9rem; line-height: 1.4; }
      table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
      th, td { padding: 4px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      thead th { border-bottom: 1px solid var(--c-bd); color: var(--c-text2); font-size: 0.76rem; font-weight: 700; }
      tbody th { width: 28%; color: var(--c-mu); font-size: 0.78rem; font-weight: 700; }
      tbody td { color: var(--c-head); font-variant-numeric: tabular-nums; }
      tbody tr { border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); }
      tbody tr.diff > * { background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); }
      tbody tr.diff td { font-weight: 800; }
      .neq { margin-right: 4px; color: var(--c-accent); font-style: normal; font-weight: 800; }
      .vdiff { display: grid; gap: 4px; margin: 0; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-s2); }
      .vdiff h3 { margin: 0; color: var(--c-head); font-size: 0.86rem; }
      .vdiff ul { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
      .vdiff li, .vdiff p { color: var(--c-text2); font-size: 0.84rem; line-height: 1.4; overflow-wrap: anywhere; }
      .vdiff li b { color: var(--c-head); }
    `,
  ],
  template: `
    <dialog #dialog class="dialog" aria-labelledby="ard-title" aria-describedby="ard-text" (close)="closed.emit()" data-testid="auto-detail">
      <div class="dialog-body">
        <h2 id="ard-title" data-testid="auto-detail-title">Viaje repetido de la placa {{ item().a.plate }} del {{ date() }}</h2>
        <p id="ard-text" data-testid="auto-detail-why">{{ why() }}</p>
        <table data-testid="auto-detail-table">
          <caption class="sr-only">Comparación entre el viaje que cuenta y el repetido</caption>
          <thead><tr><th scope="col">Dato</th><th scope="col">Viaje que cuenta</th><th scope="col">Viaje repetido (no cuenta)</th></tr></thead>
          <tbody>
            @for (field of fields(); track field.key) {
              <tr [class.diff]="field.differs" [attr.data-field]="field.key">
                <th scope="row">{{ field.label }}</th>
                <td>@if (field.differs) { <i class="neq" aria-hidden="true">≠</i> }{{ item().b ? field.b : 'No disponible' }}</td>
                <td>@if (field.differs) { <i class="neq" aria-hidden="true">≠</i> }{{ field.a }}@if (field.differs) { <span class="sr-only"> (es distinto en el otro registro)</span> }</td>
              </tr>
            }
          </tbody>
        </table>
        @if (vehicleDiffs().length > 0 || notes().length > 0) {
          <section class="vdiff" aria-label="Diferencias en los datos del vehículo" data-testid="auto-detail-vehicle">
            @if (vehicleDiffs().length > 0) {
              <h3>El archivo trae datos distintos del vehículo en los dos registros</h3>
              <ul>
                @for (diff of vehicleDiffs(); track diff.label) {
                  <li data-testid="auto-detail-diff"><b>{{ diff.label }}:</b> primer registro «{{ diff.anchor }}», registro repetido «{{ diff.repeated }}»</li>
                }
              </ul>
            }
            @for (note of notes(); track note) { <p data-testid="auto-detail-note">{{ note }}</p> }
          </section>
        }
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-primary" data-testid="auto-detail-close" (click)="close()">Cerrar</button>
      </div>
    </dialog>
  `,
})
export class AutoResolvedDetailComponent {
  readonly item = input.required<PossibleDuplicate>();
  readonly closed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly fields = computed(() => comparisonFields(this.item()));
  protected readonly date = computed(() => tripDateText(this.item().a.tripDate));
  protected readonly why = computed(() => autoResolvedSentence(this.item()));
  protected readonly vehicleDiffs = computed(() => vehicleDifferenceViews(this.item().evidence));
  protected readonly notes = computed(() => qualityNoteLines(this.item().evidence));

  constructor() {
    afterNextRender(() => {
      const element = this.dialog().nativeElement;

      if (!element.open) element.showModal();
    });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}
