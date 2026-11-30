import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ConsolidationExcluded } from '../../domain/models/reconciliation';
import { NOTHING_EXCLUDED, excludedItems } from './consolidation.view';

/**
 * «Excluido o pendiente»: lo que el servidor dejó fuera del total o cuenta con salvedad (pares pendientes, conflictos sin declaración elegida,
 * operaciones sin declaración en el inventario, pares con un lado faltante y operaciones con una sola declaración). Lo declarado por cada empresa se muestra por separado,
 * nunca sumado entre empresas. Solo muestra los renglones con algo; cada uno que se resuelve revisando operaciones compartidas lleva el atajo a esa pestaña.
 */
@Component({
  selector: 'app-consolidation-excluded',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      h3 { margin: 0 0 2px; font-size: 1.02rem; color: var(--c-head); }
      .sub { margin: 0 0 10px; color: var(--c-text2); font-size: 0.86rem; line-height: 1.4; }
      .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
      .item { display: grid; gap: 6px; padding: 12px 14px; border: 1px solid var(--c-warning); border-radius: 12px; background: var(--c-warn-soft); }
      .item h4 { margin: 0; display: flex; gap: 8px; align-items: center; font-size: 0.92rem; color: var(--c-head); }
      .item h4 i { font-style: normal; display: inline-grid; place-items: center; width: 20px; height: 20px; flex: none; border-radius: 50%; background: var(--c-sf); border: 1px solid var(--c-warning); font-size: 0.8rem; font-weight: 800; }
      .item p { margin: 0; color: var(--c-text2); font-size: 0.84rem; line-height: 1.4; }
      .by { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0; font-size: 0.86rem; color: var(--c-head); }
      .by span { font-variant-numeric: tabular-nums; }
      .by b { color: var(--c-head); }
      .done { margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--c-ok-soft); color: var(--c-head); font-size: 0.9rem; font-weight: 600; }
    `,
  ],
  template: `
    <section aria-labelledby="exc-h" data-testid="consolidation-excluded">
      <h3 id="exc-h">Excluido o pendiente</h3>
      <p class="sub">Lo que no suma al total o cuenta con una salvedad. Lo declarado por cada empresa se muestra por separado: nunca se suma entre empresas.</p>
      @if (items().length === 0) {
        <p class="done" data-testid="excluded-none">{{ nothing }}</p>
      } @else {
        <ul class="list" data-testid="excluded-list">
          @for (item of items(); track item.key) {
            <li class="item" data-testid="excluded-item" [attr.data-key]="item.key">
              <h4><i aria-hidden="true">!</i>{{ item.title }}</h4>
              <p>{{ item.detail }}</p>
              @if (item.byCompany.length > 0) {
                <p class="by">@for (company of item.byCompany; track company.who) { <span><b>{{ company.who }}:</b> {{ company.text }}</span> }</p>
              }
              @if (item.review && canReview()) { <button type="button" class="btn btn-secondary btn-sm" style="justify-self: start" data-testid="excluded-review" (click)="review.emit()">Revisar operaciones compartidas</button> }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class ConsolidationExcludedComponent {
  readonly excluded = input.required<ConsolidationExcluded>();
  readonly activeOrganizationId = input.required<string | null>();
  /** La persona puede revisar y decidir operaciones compartidas (`imports:create`). */
  readonly canReview = input(false);
  readonly review = output();

  protected readonly nothing = NOTHING_EXCLUDED;
  protected readonly items = computed(() => excludedItems(this.excluded(), this.activeOrganizationId()));
}
