import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, signal } from '@angular/core';
import { ConsolidatedOperation } from '../../domain/models/reconciliation';
import { PagerComponent } from '../../shared/ui/pager.component';
import { declarationText, kgText, listedText, operationStateLabel, selectedText } from './consolidation.view';

export const OPERATION_PAGE_SIZES: readonly number[] = [5, 10, 25];

/**
 * Operaciones que componen el consolidado (hasta 200, las primeras por fecha) con las declaraciones de cada una. De la propia empresa se ve el detalle;
 * de la otra solo lado, nombre y kg acordados. Paginado en pantalla (sin scroll interno); el servidor ya entregó todo, no se pide nada más.
 */
@Component({
  selector: 'app-consolidation-operations',
  imports: [DatePipe, PagerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      h3 { margin: 0 0 2px; font-size: 1.02rem; color: var(--c-head); }
      .sub { margin: 0 0 10px; color: var(--c-text2); font-size: 0.86rem; line-height: 1.4; }
      .tbl { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
      .tbl th { text-align: left; padding: 10px 12px; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--c-text2); background: var(--c-s2); border-bottom: 2px solid color-mix(in srgb, var(--c-primary) 35%, var(--c-bd)); }
      .tbl th.num, .tbl td.num { text-align: right; }
      .tbl td { padding: 10px 12px; border-bottom: 1px solid var(--c-bd); vertical-align: top; overflow-wrap: anywhere; }
      .tbl tbody tr:last-child td { border-bottom: 0; }
      .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
      .nw { white-space: nowrap; }
      .decl { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
      .decl li { color: var(--c-head); }
      .decl li.other { color: var(--c-text2); }
      .pick { margin: 4px 0 0; color: var(--c-accent); font-size: 0.82rem; font-weight: 600; }
      .empty { padding: 16px 14px; text-align: center; color: var(--c-mu); border: 1px dashed var(--c-bd); border-radius: 12px; font-size: 0.88rem; }
    `,
  ],
  template: `
    <section aria-labelledby="ops-h" data-testid="consolidation-operations">
      <h3 id="ops-h">Operaciones que suman al total</h3>
      <p class="sub">Cada operación aporta una sola vez, aunque las dos empresas la hayan declarado. De la otra empresa solo ves el lado, su nombre y los kg acordados.</p>
      @if (operations().length === 0) {
        <p class="empty" data-testid="ops-empty">Aún no hay operaciones confirmadas por las dos empresas en este periodo.</p>
      } @else {
        @if (listed(); as note) { <p class="sub" data-testid="ops-listed">{{ note }}</p> }
        <table class="tbl" data-testid="ops-table">
          <caption class="sr-only">Operaciones del consolidado</caption>
          <thead><tr><th scope="col">Fecha</th><th scope="col">Estado</th><th scope="col">Declaraciones</th><th scope="col" class="num">Aporta</th></tr></thead>
          <tbody>
            @for (operation of visible(); track operation.operationId) {
              <tr data-testid="ops-row">
                <td class="nw">{{ operation.tripDate | date: 'd MMM y' }}</td>
                <td><span class="badge" [class.badge-success]="operation.state === 'CONFIRMED' && !operation.singleDeclaration" [class.badge-warning]="operation.state === 'CONFLICT_RESOLVED' || operation.singleDeclaration">{{ stateLabel(operation) }}</span></td>
                <td>
                  <ul class="decl">
                    @for (item of operation.declarations; track item.side) { <li [class.other]="!item.mine" data-testid="ops-declaration">{{ declarationLine(item) }}</li> }
                  </ul>
                  @if (selected(operation); as chosen) { <p class="pick" data-testid="ops-selected">{{ chosen }}</p> }
                </td>
                <td class="num" data-testid="ops-kg">{{ kg(operation.kgCo2) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <app-pager [page]="page()" [pageSize]="pageSize()" [total]="operations().length" [sizes]="sizes" (pageChange)="page.set($event)" (sizeChange)="setSize($event)" />
      }
    </section>
  `,
})
export class ConsolidationOperationsComponent {
  readonly operations = input.required<readonly ConsolidatedOperation[]>();
  /** Cuántas operaciones cuentan en el total según el servidor (puede ser más que las que lista). */
  readonly counted = input.required<number>();

  protected readonly sizes = OPERATION_PAGE_SIZES;
  /** Vuelve a la primera página cuando llega otro consolidado (otro vínculo o periodo). */
  protected readonly page = linkedSignal<readonly ConsolidatedOperation[], number>({ source: this.operations, computation: () => 1 });
  protected readonly pageSize = signal(OPERATION_PAGE_SIZES[0]);
  protected readonly visible = computed(() => this.operations().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  protected readonly listed = computed(() => listedText(this.operations().length, this.counted()));
  protected readonly stateLabel = operationStateLabel;
  protected readonly declarationLine = declarationText;
  protected readonly selected = selectedText;
  protected readonly kg = kgText;

  protected setSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }
}
