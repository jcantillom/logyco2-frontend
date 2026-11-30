import { ChangeDetectionStrategy, Component, computed, effect, inject, output, untracked } from '@angular/core';
import { AccessPolicy } from '../../core/auth/access-policy';
import { reloadOnContextChange, OrganizationContext } from '../../core/org/organization-context';
import { BarChartComponent } from '../../shared/ui/charts/bar-chart.component';
import { PeriodFilterComponent } from '../my-emissions/period-filter.component';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { fuelLabel } from '../vehicles/vehicles.labels';
import { ConsolidationExcludedComponent } from './consolidation-excluded.component';
import { ConsolidationOperationsComponent } from './consolidation-operations.component';
import { ConsolidationFacade } from './consolidation.facade';
import {
  CONSOLIDATION_METHOD,
  COVERAGE_NOTE,
  ENDED_NOTE,
  WHY_NOT_SUM,
  WHY_NOT_SUM_TITLE,
  consentGuidance,
  coveragePctText,
  independentLabel,
  kgText,
  monthBars,
  periodText,
} from './consolidation.view';
import { formatKgExact } from '../../shared/ui/footprint.format';
import { formatCount } from '../../shared/ui/number-format';
import { plural } from '../../shared/ui/plural';

/** Adónde pide ir la pantalla dentro de «Empresas vinculadas». */
export type ConsolidationTarget = 'linked' | 'shared';

/**
 * «Consolidado» de «Empresas vinculadas»: el total de la empresa y una empresa vinculada sin doble conteo (una contribución por operación física),
 * con lo independiente de cada una, lo compartido, la cobertura por número de operaciones, el desglose por mes y combustible, las operaciones
 * que lo componen y lo excluido o pendiente. Todas las cifras las entrega el servidor. Si falta que alguna empresa comparta resultados, no se pide
 * nada y se explica quién debe activarlo.
 */
@Component({
  selector: 'app-linked-consolidation',
  imports: [BarChartComponent, ConsolidationExcludedComponent, ConsolidationOperationsComponent, PeriodFilterComponent, ResourceStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      h2 { margin: 0; font-size: 1.15rem; color: var(--c-head); }
      h3 { margin: 0 0 8px; font-size: 1.02rem; color: var(--c-head); }
      .intro { margin: 2px 0 14px; color: var(--c-mu); font-size: 0.86rem; }
      .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; margin-bottom: 14px; }
      .f { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .f label { font-size: 0.8rem; font-weight: 650; color: var(--c-text2); }
      .ctl { min-height: 34px; max-width: 280px; padding: 0 10px; border: 1px solid var(--c-bd); border-radius: var(--radius-sm); background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.9rem; font-weight: 650; cursor: pointer; }
      .ctl:hover { border-color: color-mix(in srgb, var(--c-primary) 55%, var(--c-sf)); background: var(--c-s2); }
      .ctl:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .stack { display: grid; gap: 14px; }
      .card { padding: 16px 18px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); min-width: 0; }
      .head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
      .head h3 { margin: 0; }
      .head .grow { flex: 1 1 auto; }
      .total { margin: 6px 0 2px; font-size: 2rem; font-weight: 800; line-height: 1.1; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .total small { font-size: 0.95rem; font-weight: 700; color: var(--c-text2); }
      .method { margin: 0 0 12px; color: var(--c-text2); font-size: 0.86rem; }
      .eq { display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px; }
      .term { flex: 1 1 170px; min-width: 0; display: grid; gap: 2px; align-content: start; padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-s2); }
      .term.result { border-color: var(--c-primary); background: var(--c-sf); box-shadow: 0 0 0 1px var(--c-primary); }
      .term span { font-size: 0.78rem; font-weight: 650; color: var(--c-text2); }
      .term b { font-size: 1.1rem; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .term small { color: var(--c-mu); font-size: 0.78rem; }
      .op { align-self: center; font-size: 1.2rem; font-weight: 800; color: var(--c-accent); }
      .banner { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 12px; padding: 10px 12px; border-radius: 10px; background: var(--c-info-bg); color: var(--c-info); font-size: 0.86rem; line-height: 1.45; font-weight: 600; }
      .banner.warn { background: var(--c-warn-soft); color: var(--c-head); border: 1px solid var(--c-warning); }
      details { margin-top: 12px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-s2); padding: 8px 12px; }
      summary { cursor: pointer; font-weight: 700; font-size: 0.88rem; color: var(--c-accent); }
      summary:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      details p { margin: 8px 0 0; color: var(--c-text2); font-size: 0.86rem; line-height: 1.5; }
      .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .big { margin: 2px 0 4px; font-size: 1.7rem; font-weight: 800; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .muted { margin: 0; color: var(--c-text2); font-size: 0.84rem; line-height: 1.4; }
      dl.states { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin: 10px 0 0; font-size: 0.86rem; }
      dl.states dt { color: var(--c-text2); } dl.states dd { margin: 0; text-align: right; font-weight: 700; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .tbl { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
      .tbl th { text-align: left; padding: 8px 10px; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--c-text2); background: var(--c-s2); border-bottom: 2px solid color-mix(in srgb, var(--c-primary) 35%, var(--c-bd)); }
      .tbl td { padding: 8px 10px; border-bottom: 1px solid var(--c-bd); }
      .tbl tbody tr:last-child td { border-bottom: 0; }
      .tbl .num { text-align: right; font-variant-numeric: tabular-nums; }
      .guide { display: grid; gap: 8px; padding: 18px 20px; border: 1px solid var(--c-warning); border-radius: 14px; background: var(--c-warn-soft); }
      .guide h3 { margin: 0; }
      .guide p { margin: 0; color: var(--c-head); font-size: 0.9rem; line-height: 1.5; }
      .guide .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
      @media (max-width: 900px) { .grid2 { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <section aria-labelledby="cons-h">
      <h2 id="cons-h">Consolidado con una empresa vinculada</h2>
      <p class="intro">El resultado conjunto de tu empresa y la otra, sin contar dos veces el mismo viaje.</p>

      <app-resource-state [status]="facade.linksStatus()" [error]="facade.linksError()" [empty]="facade.links().length === 0" emptyTitle="Aún no tienes empresas vinculadas" emptyMessage="Cuando tengas un vínculo con otra empresa y ambas compartan sus resultados, aquí verás el consolidado sin doble conteo." (retry)="facade.loadLinks()">
        <div class="tools" data-testid="consolidation-tools">
          <div class="f">
            <label for="cons-link">Empresa vinculada</label>
            <select id="cons-link" class="ctl" data-testid="consolidation-link" (change)="facade.selectLink($any($event.target).value)">
              @for (link of facade.links(); track link.relationshipId) { <option [value]="link.relationshipId" [selected]="link.relationshipId === facade.relationshipId()">{{ link.counterpart.name }} · {{ link.status === 'ACTIVE' ? 'Vigente' : 'Finalizado' }}</option> }
            </select>
          </div>
          <app-emissions-period [preset]="facade.preset()" [customFrom]="facade.customFrom()" [customTo]="facade.customTo()" [invalid]="facade.customInvalid()" (presetChange)="facade.selectPreset($event)" (rangeChange)="facade.setCustomRange($event.from, $event.to)" />
        </div>

        @switch (state()) {
          @case ('invalid-period') { <p class="banner warn" role="status" data-testid="consolidation-invalid">Indica la fecha inicial y la final del periodo para ver el consolidado.</p> }
          @case ('consent') {
            <section class="guide" role="status" aria-labelledby="guide-h" data-testid="consolidation-consent">
              <h3 id="guide-h">El consolidado aún no está disponible</h3>
              <p>Para consolidar, las dos empresas deben compartir los resultados de sus viajes. Estar vinculadas no comparte ningún dato.</p>
              @for (line of guidance(); track line) { <p data-testid="consolidation-guidance">{{ line }}</p> }
              @if (guidance().length === 0) { <p data-testid="consolidation-guidance">{{ consentError() }}</p> }
              <div class="acts">
                <button type="button" class="btn btn-secondary btn-sm" data-testid="consolidation-to-links" (click)="navigate.emit('linked')">Ir a los permisos</button>
                @if (guidance().length === 0) { <button type="button" class="btn btn-secondary btn-sm" (click)="facade.loadLinks()">Actualizar</button> }
              </div>
            </section>
          }
          @default {
            <app-resource-state [status]="facade.consolidation.status()" [error]="facade.consolidation.error()" (retry)="facade.load()">
              @if (facade.consolidation.data(); as data) {
                <div class="stack" data-testid="consolidation-data">
                  @if (data.scope.linkStatus === 'ENDED') { <p class="banner" role="status" data-testid="consolidation-ended">{{ endedNote }}</p> }

                  <section class="card" aria-labelledby="total-h" data-testid="consolidation-total">
                    <div class="head">
                      <h3 id="total-h" class="grow">Total consolidado</h3>
                      <span class="badge" data-testid="consolidation-period">{{ period(data.scope) }}</span>
                      @if (data.totals.partial) { <span class="badge badge-warning" data-testid="consolidation-partial">Resultado parcial</span> }
                    </div>
                    <p class="total" data-testid="consolidation-total-kg">{{ kg(data.totals.kgCo2) }}</p>
                    <p class="method" data-testid="consolidation-method">Método: {{ method }}. Nunca se suma un inventario con el otro.</p>
                    <div class="eq" role="group" aria-label="De dónde sale el total" data-testid="consolidation-equation">
                      @for (figure of data.independent; track figure.organizationId) {
                        <div class="term" data-testid="consolidation-independent"><span>{{ independentName(figure) }}</span><b>{{ kg(figure.kgCo2) }}</b><small>{{ trips(figure.trips) }}</small></div>
                        <span class="op" aria-hidden="true">+</span>
                      }
                      <div class="term" data-testid="consolidation-shared"><span>Operaciones compartidas</span><b>{{ kg(data.totals.operationsKgCo2) }}</b><small>{{ operationsCounted(data.totals.operationsCounted) }}</small></div>
                      <span class="op" aria-hidden="true">=</span>
                      <div class="term result"><span>Total consolidado</span><b>{{ kg(data.totals.kgCo2) }}</b></div>
                    </div>
                    <details data-testid="consolidation-why">
                      <summary>{{ whyTitle }}</summary>
                      @for (paragraph of why; track paragraph) { <p>{{ paragraph }}</p> }
                    </details>
                  </section>

                  <div class="grid2">
                    <section class="card" aria-labelledby="cov-h" data-testid="consolidation-coverage">
                      <h3 id="cov-h">Cobertura de la conciliación</h3>
                      <p class="big" data-testid="coverage-pct">{{ coveragePct(data.coverage.pct) }}</p>
                      <p class="muted" data-testid="coverage-counts">{{ operationsReconciled(data.coverage.reconciled) }} · {{ unresolved(data.coverage.unresolved) }}</p>
                      <p class="muted" data-testid="coverage-note">{{ coverageNote }}</p>
                      <dl class="states" data-testid="consolidation-states">
                        <dt>Confirmadas</dt><dd>{{ count(data.operationsByState.confirmed) }}</dd>
                        <dt>Conflicto resuelto</dt><dd>{{ count(data.operationsByState.conflictResolved) }}</dd>
                        <dt>Conflicto sin declaración elegida</dt><dd>{{ count(data.operationsByState.conflictPending) }}</dd>
                        <dt>Posibles, por confirmar</dt><dd>{{ count(data.operationsByState.possiblePending) }}</dd>
                        <dt>Viajes distintos</dt><dd>{{ count(data.operationsByState.distinct) }}</dd>
                      </dl>
                    </section>
                    <section class="card" aria-labelledby="fuel-h" data-testid="consolidation-fuel">
                      <h3 id="fuel-h">Por combustible</h3>
                      @if (data.byFuel.length === 0) {
                        <p class="muted">Sin datos de combustible en este periodo.</p>
                      } @else {
                        <table class="tbl">
                          <caption class="sr-only">Emisiones consolidadas por combustible</caption>
                          <thead><tr><th scope="col">Combustible</th><th scope="col" class="num">kg CO₂</th></tr></thead>
                          <tbody>@for (item of data.byFuel; track item.fuelType) { <tr data-testid="fuel-row"><td>{{ fuel(item.fuelType) }}</td><td class="num">{{ kgValue(item.kgCo2) }}</td></tr> }</tbody>
                        </table>
                      }
                    </section>
                  </div>

                  <section class="card" aria-labelledby="month-h" data-testid="consolidation-months">
                    <h3 id="month-h">Por mes</h3>
                    @if (data.byMonth.length === 0) { <p class="muted">Sin datos por mes en este periodo.</p> } @else { <app-bar-chart [data]="bars(data.byMonth)" title="Emisiones consolidadas por mes" [labelExtremes]="true" /> }
                  </section>

                  @if (data.excluded; as excluded) {
                    <section class="card"><app-consolidation-excluded [excluded]="excluded" [activeOrganizationId]="activeOrganizationId()" [canReview]="canReview()" (review)="navigate.emit('shared')" /></section>
                  }

                  <section class="card"><app-consolidation-operations [operations]="data.operations" [counted]="data.totals.operationsCounted" /></section>
                </div>
              }
            </app-resource-state>
          }
        }
      </app-resource-state>
    </section>
  `,
})
export class LinkedConsolidationComponent {
  protected readonly facade = inject(ConsolidationFacade);
  private readonly access = inject(AccessPolicy);
  private readonly context = inject(OrganizationContext);

  /** Pide ir a «Vinculadas» (permisos) o a «Operaciones compartidas» (revisar pendientes y conflictos). */
  readonly navigate = output<ConsolidationTarget>();

  protected readonly method = CONSOLIDATION_METHOD;
  protected readonly coverageNote = COVERAGE_NOTE;
  protected readonly endedNote = ENDED_NOTE;
  protected readonly whyTitle = WHY_NOT_SUM_TITLE;
  protected readonly why = WHY_NOT_SUM;
  protected readonly period = periodText;
  protected readonly kg = kgText;
  protected readonly kgValue = formatKgExact;
  protected readonly bars = monthBars;
  protected readonly coveragePct = coveragePctText;
  protected readonly fuel = fuelLabel;
  protected readonly count = formatCount;
  protected readonly canReview = computed(() => this.access.can('imports:create'));
  protected readonly activeOrganizationId = computed(() => this.context.activeOrganizationId());
  protected readonly guidance = computed(() => {
    const link = this.facade.selectedLink();

    return link ? consentGuidance(link) : [];
  });
  protected readonly consentError = computed(() => this.facade.consolidation.error()?.message ?? '');

  /** Qué se muestra: el rango a mano incompleto, la guía de permisos (falta compartir, o el servidor respondió `CONSENT_REQUIRED`) o el consolidado con sus estados. */
  protected readonly state = computed<'invalid-period' | 'consent' | 'data'>(() => {
    const link = this.facade.selectedLink();

    if (this.facade.customInvalid()) return 'invalid-period';
    if (link && (!link.resultsShared || this.facade.consolidation.error()?.code === 'CONSENT_REQUIRED')) return 'consent';

    return 'data';
  });

  constructor() {
    reloadOnContextChange(() => this.facade.loadLinks());
    // Cada vez que llegan los vínculos se mantiene uno elegido y se pide su consolidado.
    effect(() => {
      this.facade.links();
      untracked(() => this.facade.sync());
    });
  }

  protected independentName(figure: { organizationId: string; name: string }): string {
    return independentLabel(figure, this.activeOrganizationId());
  }

  protected trips(value: number): string {
    return plural(value, 'viaje', 'viajes');
  }

  protected operationsCounted(value: number): string {
    return plural(value, 'operación', 'operaciones');
  }

  protected operationsReconciled(value: number): string {
    return plural(value, 'operación conciliada', 'operaciones conciliadas');
  }

  protected unresolved(value: number): string {
    return `${formatCount(value)} sin resolver`;
  }
}
