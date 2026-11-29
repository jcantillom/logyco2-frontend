import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { Footprint } from '../../domain/models/footprint';
import { AppliedFactors, IntensityReport } from '../../domain/models/my-emissions';
import { COVERAGE_CAVEAT, formatKgCo2, formatTonnes } from '../../shared/ui/footprint.format';
import { ROUTE_PIN_ICON, TRUCK_ICON } from '../../shared/ui/icons';
import { KpiTileComponent } from '../../shared/ui/kpi-tile.component';
import { factorUnit, originClass, tripsText } from '../dashboard/methodology.view';
import { CoverageRingComponent } from './coverage-ring.component';
import { MySectionComponent } from './my-emissions-section.component';
import { NoteChipComponent } from './note-chip.component';
import { BreakdownRow, ComparisonView, INTENSITY_KEYS, IndicatorView, comparisonView, configurationRows, countText, distanceBasisTag, factorLocation, factorValueText, fuelRows, highestIntensityText, indicatorView, isApproximateDistance, kgPerKmText, percentText, topShareText, tripsLabel } from './my-emissions.view';
import { COMPACT_STYLES, SECTION_BODY_STYLES } from './my-emissions.styles';
import { TOP_BREAKDOWN_ROWS } from './my-emissions.constants';

const ICONS = {
  leaf: 'M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19c2-5 6-8 10-10',
  road: 'M4 12h15M14 6l6 6-6 6',
  trips: ROUTE_PIN_ICON,
  truck: TRUCK_ICON,
};

/**
 * «Cifras»: lo contabilizado del periodo de un vistazo. Cuatro tarjetas (emisiones en kg con su equivalente en t, viajes, distancia y carga, cada subconjunto con los viajes
 * que lo componen), el reparto por combustible y por configuración de vehículo (las mayores y «Otras»; cada fila es una fila de la tabla de datos —la alternativa accesible—
 * con una barra de su parte del total) y, abajo, el origen del dato (barra y leyenda) y la cobertura (anillo, calculados de los elegibles y lo que aún no suma). Los números y
 * las barras llevan el mensaje; el detalle va en popovers. La huella manda en la sección (carga, error y vacío); distancia, carga y desglose vienen de la intensidad y fallan
 * aparte, con su propio «Reintentar». Presentacional: textos y porcentajes salen del servidor.
 */
@Component({
  selector: 'app-figures-section',
  imports: [MySectionComponent, NoteChipComponent, KpiTileComponent, CoverageRingComponent, RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SECTION_BODY_STYLES,
    COMPACT_STYLES,
    `
      .body { container-type: inline-size; display: grid; gap: 12px; --kpi-cap: 0.8rem; }
      .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
      .pane { display: grid; align-content: start; gap: 6px; min-width: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .pane h3 { margin: 0; font-size: 0.95rem; }
      .pane-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; }
      .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .tbl { display: flex; flex-direction: column; }
      .take { margin: auto 0 0; padding-top: 6px; border-top: 1px solid var(--c-bd); font-size: 0.9rem; font-weight: 600; color: var(--c-head); }
      .meth { display: flex; align-items: flex-end; justify-content: space-between; gap: 4px 12px; margin-top: 6px; padding: 6px 10px; border-radius: 10px; background: var(--c-s2); }
      .meth dl { display: grid; gap: 1px; margin: 0; min-width: 0; font-size: 0.85rem; }
      .meth dl div { display: flex; gap: 8px; min-width: 0; }
      .meth dt { flex: none; width: 64px; color: var(--c-text2); font-weight: 600; }
      .meth dd { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c-head); }
      .meth .lnk { flex: none; font-size: 0.85rem; white-space: nowrap; }
      .take.roomy { display: none; }
      .strip { grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; gap: 8px 12px; }
      .inds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 0; }
      .ind { position: relative; display: grid; align-content: start; gap: 3px; min-width: 0; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-s2); }
      .ind dt { font-size: 0.8rem; font-weight: 650; color: var(--c-text2); }
      .ind dd { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin: 0; }
      .ind .v { font-size: 1.5rem; font-weight: 750; line-height: 1.1; letter-spacing: -0.02em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .ind .v.na { color: var(--c-text2); }
      .ind .u { font-size: 0.8rem; font-weight: 700; color: var(--c-text2); white-space: nowrap; }
      .ind .cov { display: grid; grid-template-columns: minmax(24px, 1fr) auto; align-items: center; gap: 8px; margin: 0; }
      .ind .pctx { font-size: 0.8rem; font-weight: 650; color: var(--c-text2); font-variant-numeric: tabular-nums; }
      .ind .why { margin: 0; font-size: 0.8rem; line-height: 1.3; color: var(--c-warning); }
      .strip .chips { display: grid; align-content: center; justify-items: start; gap: 6px; }
      .def { display: block; margin-bottom: 4px; }
      .src { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
      .ind .delta { position: absolute; top: 6px; right: 8px; }
      .delta { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; font-size: 0.8rem; font-weight: 700; font-variant-numeric: tabular-nums; background: var(--c-s3); color: var(--c-head); }
      .delta.down { background: color-mix(in srgb, var(--c-chart-2) 18%, var(--c-sf)); }
      .delta.up { background: var(--c-warn-soft); box-shadow: inset 0 0 0 1px var(--c-dot-warning); color: var(--c-warning); }
      .dt .sub { display: inline; margin-left: 6px; }
      .dt td.pc-cell { min-width: 110px; }
      .bar { display: flex; gap: 2px; height: 12px; border-radius: 6px; overflow: hidden; background: var(--c-s3); }
      .bar i { display: block; min-width: 3px; }
      .o0 { background: var(--c-chart-7); } .o1 { background: var(--c-chart-2); } .o2 { background: var(--c-chart-1); } .o3 { background: var(--c-chart-3); } .o4 { background: var(--c-chart-6); }
      .legend { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
      .legend li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; font-size: 0.9rem; }
      .legend .sw { width: 10px; height: 10px; border-radius: 3px; }
      .legend .lbl { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c-head); font-weight: 650; }
      .legend .fig { font-variant-numeric: tabular-nums; color: var(--c-head); font-weight: 700; }
      .legend li.zero .lbl, .legend li.zero .fig { color: var(--c-text2); font-weight: 500; }
      .legend li.zero .sw { opacity: 0.5; }
      .cov { display: flex; align-items: center; gap: 16px; --ring: 92px; }
      .cov-info { display: grid; gap: 6px; min-width: 0; }
      .cov-line { margin: 0; font-size: 0.95rem; color: var(--c-text2); font-variant-numeric: tabular-nums; }
      .cov-line b { color: var(--c-head); }
      .chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
      @media (max-height: 859px) { .body { gap: 6px; } .pane { padding: 6px 12px; gap: 3px; } .legend { gap: 0; } .legend li.zero { display: none; } .cov { --ring: 76px; } }
      @media (min-height: 960px) { .body { gap: 16px; } .pane { padding: 14px 18px; gap: 10px; } .cov { --ring: 112px; } }
      @container (max-width: 820px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (min-height: 860px) { .take, .take.roomy { display: block; } }
      @container (max-width: 700px) { .cols { grid-template-columns: minmax(0, 1fr); } .inds { grid-template-columns: minmax(0, 1fr); } .strip { grid-template-columns: minmax(0, 1fr); } }
      .empty { display: grid; gap: 6px; padding: 8px 0; }
      .empty strong { color: var(--c-head); }
    `,
  ],
  template: `
    <app-me-section title="Cifras" testId="section-figures" [status]="footprintStatus()" [error]="footprintError()" (retry)="retryFootprint.emit()">
      @if (footprint(); as f) {
        @if (f.totals.tripsCalculated === 0) {
          <div class="empty" data-testid="figures-empty">
            <strong>No hay viajes contabilizados en este periodo.</strong>
            <p class="note">
              Aún no hay emisiones calculadas para estas fechas.
              @if (canUpload()) { Sube tu información en <a class="lnk" routerLink="/cargas">Cargar información</a> o elige otro periodo. } @else { Elige otro periodo o pide a quien administra tu empresa que cargue la información. }
            </p>
          </div>
        } @else {
          <div class="body">
            <div class="kpis" data-testid="figures-stats">
              <app-kpi-tile size="sm" data-testid="figure-kg" label="Emisiones del periodo" [value]="kg(f.totals.kgCo2) + ' kg CO₂'" [caption]="tonnesCaption()" [icon]="icons.leaf" />
              <app-kpi-tile size="sm" data-testid="figure-trips" label="Viajes contabilizados" [value]="trips(f.totals.tripsCalculated)" [icon]="icons.trips" [iconSolid]="true" />
              <app-kpi-tile size="sm" data-testid="figure-distance" label="Distancia" [value]="distanceValue()" [caption]="distanceCaption()" [icon]="icons.road" [status]="intensityStatus()" (retry)="retryIntensity.emit()" />
              <app-kpi-tile size="sm" data-testid="figure-cargo" label="Carga transportada" [value]="cargoValue()" [caption]="cargoCaption()" [icon]="icons.truck" [status]="intensityStatus()" (retry)="retryIntensity.emit()" />
            </div>

            @if (intensityStatus() === 'ready' && intensity(); as r) {
              <div class="pane strip" data-testid="figures-intensity">
                <dl class="inds">
                  @for (i of indicators(); track i.key) {
                    <div class="ind" [attr.data-testid]="'strip-' + i.key" [attr.data-state]="i.state" [attr.title]="i.qualifying">
                      <dt>{{ i.title }}</dt>
                      <dd>
                        <span class="fig"><b class="v" [class.na]="i.valueText === null">{{ i.valueText ?? 'n/a' }}</b>{{ ' ' }}<span class="u">{{ i.unit }}</span></span>
                        @if (i.key === 'perKm' && comparison(); as c) {
                          @if (c.shown) { <span class="delta" [class]="'delta ' + c.direction" data-testid="strip-delta" title="Variación frente al periodo anterior del mismo largo"><span class="sr-only">{{ c.direction === 'down' ? 'Baja ' : c.direction === 'up' ? 'Sube ' : '' }}</span>{{ c.direction === 'down' ? '▼' : c.direction === 'up' ? '▲' : '' }} {{ c.deltaText }}<span aria-hidden="true"> vs. anterior</span><span class="sr-only"> frente al periodo anterior</span></span> }
                        }
                      </dd>
                      @if (i.note) {
                        <p class="why" data-testid="strip-coverage">{{ i.note }}</p>
                      } @else {
                        <p class="cov" data-testid="strip-coverage"><span class="trk" aria-hidden="true"><i [style.width.%]="i.coveragePct ?? 0"></i></span><span class="pctx">{{ i.coverageText }}<span class="sr-only"> de los viajes: {{ i.qualifying }}</span></span></p>
                      }
                    </div>
                  }
                </dl>
                <div class="chips">
                  <app-me-note label="Cómo se calcula">
                    <span data-testid="strip-definitions">
                      @for (i of indicators(); track i.key) {
                        <span class="def"><b>{{ i.title }}.</b> {{ i.definition ?? '—' }} <span class="muted">{{ i.qualifying }}.</span></span>
                      }
                    </span>
                    @if (comparison(); as c) {
                      @if (c.shown) { <span class="def" data-testid="comparison"><b>Periodo anterior.</b> <span data-testid="comparison-previous">{{ c.previousText }}</span>{{ c.previousPeriod ? ' · ' + c.previousPeriod : '' }}</span> }
                      @else { <span class="def" data-testid="comparison"><b>No se compara con el periodo anterior.</b> <span data-testid="comparison-note">{{ c.note }}</span></span> }
                    }
                    <span class="def muted">Cifras de tu empresa: no se comparan con referentes externos.</span>
                  </app-me-note>
                  <app-me-note label="De dónde sale la distancia">
                    <ul class="src" data-testid="distance-sources">
                      @for (d of r.distanceSources; track d.source) {
                        <li>
                          <b>{{ d.label }}</b>
                          @if (basisTag(d.basis); as b) { {{ ' ' }}<span class="tag" data-testid="distance-basis" [attr.title]="b.title">{{ b.text }}</span> }
                          @if (approximate(d.source)) { {{ ' ' }}<span class="tag warn" data-testid="route-approx" title="Es una aproximación, no la distancia medida en el viaje.">aproximada</span> }
                          · {{ pct(d.pct) }} · {{ count(d.distanceKm) }} km · {{ trips(d.trips) }}
                        </li>
                      } @empty { <li class="muted">Ningún viaje del periodo tiene distancia válida.</li> }
                    </ul>
                  </app-me-note>
                </div>
              </div>
            }

            @if (intensityStatus() === 'ready' && intensity()) {
              <div class="cols" data-testid="figures-breakdowns">
                <div class="pane tw tbl">
                  <table class="dt" data-testid="by-fuel">
                    <caption>Por combustible</caption>
                    <thead><tr><th scope="col">Combustible</th><th scope="col" class="n">kg CO₂</th><th scope="col">Parte</th><th scope="col" class="n">Viajes</th><th scope="col" class="n">kg CO₂/km</th></tr></thead>
                    <tbody>@for (r of fuels(); track r.key) { <ng-container *ngTemplateOutlet="row; context: { $implicit: r }" /> }</tbody>
                  </table>
                  @if (fuelTakeaway(); as t) { <p class="take" data-testid="fuel-takeaway">{{ t }}</p> }
                  <div class="meth" data-testid="figures-method">
                    <dl>
                      @if (methodText(); as m) { <div><dt>Método</dt><dd data-testid="method-line">{{ m }}</dd></div> }
                      @if (factorText(); as f) { <div><dt>Factor</dt><dd data-testid="factor-line" [attr.title]="factorTitle()">{{ f }}</dd></div> }
                      @if (distanceText(); as d) { <div><dt>Distancia</dt><dd data-testid="distance-line">{{ d }}</dd></div> }
                    </dl>
                    <button type="button" class="lnk" data-testid="method-link" (click)="openMethod.emit()">Ver metodología</button>
                  </div>
                </div>
                <div class="pane tw tbl">
                  <table class="dt" data-testid="by-configuration">
                    <caption>Por configuración de vehículo</caption>
                    <thead><tr><th scope="col">Configuración</th><th scope="col" class="n">kg CO₂</th><th scope="col">Parte</th><th scope="col" class="n">Viajes</th><th scope="col" class="n">kg CO₂/km</th></tr></thead>
                    <tbody>@for (r of configurations(); track r.key) { <ng-container *ngTemplateOutlet="row; context: { $implicit: r }" /> }</tbody>
                  </table>
                  @if (configurationTakeaway(); as t) { <p class="take roomy" data-testid="configuration-takeaway">{{ t }}</p> }
                </div>
              </div>
            } @else if (intensityStatus() === 'error') {
              <p class="inline-err" role="alert" data-testid="figures-intensity-error">{{ intensityError()?.message ?? 'No se pudo cargar el desglose.' }} <button type="button" class="btn btn-secondary btn-sm" (click)="retryIntensity.emit()">Reintentar</button></p>
            } @else {
              <span class="skeleton inline-sk" role="status" aria-busy="true"><span class="sr-only">Cargando el desglose…</span></span>
            }

            <div class="cols">
              <div class="pane" data-testid="figures-origin">
                <div class="pane-head">
                  <h3>Origen del dato</h3>
                  @if (f.dataOriginShare; as share) {
                    <app-me-note label="Dato declarado, no verificado"><span data-testid="figures-verification">{{ share.verification }}</span> <span class="muted">{{ share.rounding }}</span></app-me-note>
                  }
                </div>
                @if (f.dataOriginShare; as share) {
                  <div class="bar" role="img" [attr.aria-label]="'Origen del dato: ' + originText()">@for (s of segments(); track s.key) { <i [class]="originClass(s.key)" [style.flex-grow]="s.pct"></i> }</div>
                  <ul class="legend">
                    @for (b of buckets(); track b.key) {
                      <li [class.zero]="!b.pct" [attr.title]="b.meaning"><span class="sw" [class]="originClass(b.key)" aria-hidden="true"></span><span class="lbl">{{ b.label }}</span><span class="fig">{{ pct(b.pct) }}</span></li>
                    }
                  </ul>
                } @else {
                  <p class="note">El servidor no entregó el origen del dato de este periodo.</p>
                }
              </div>
              <div class="pane" data-testid="figures-coverage">
                <h3>Cobertura</h3>
                @if (f.inventoryCoverage; as c) {
                  <div class="cov">
                    <app-coverage-ring [pct]="c.coveragePct" />
                    <div class="cov-info">
                      <p class="cov-line"><b data-testid="coverage-line">{{ count(c.calculatedTrips) }} de {{ count(c.eligibleTrips) }} viajes elegibles calculados</b> ({{ pct(c.coveragePct) }})</p>
                      <div class="chips">
                        @if (pendingNote(); as pending) { <app-me-note label="Hay viajes sin calcular" tone="warn"><span data-testid="figures-pending">{{ pending }}</span></app-me-note> }
                        <app-me-note label="Cobertura por viajes"><span data-testid="figures-caveat">{{ coverageCaveat }}</span></app-me-note>
                        @if (pendingNote() && canUpload()) { <a class="lnk" routerLink="/operaciones" [queryParams]="{ view: 'pending' }" data-testid="figures-pending-link">Ver viajes pendientes</a> }
                      </div>
                    </div>
                  </div>
                } @else {
                  <p class="note">El servidor no entregó la cobertura de este periodo.</p>
                }
              </div>
            </div>
          </div>
        }
      }
    </app-me-section>

    <ng-template #row let-r>
      <tr [class.other]="r.other">
        <th scope="row">{{ r.label }}@if (r.detail) { <span class="sub">{{ r.detail }}</span> }</th>
        <td class="n">{{ kg(r.kgCo2) }}</td>
        <td class="pc-cell">
          <span class="pc">
            <span class="trk" aria-hidden="true"><i [style.width.%]="r.pct ?? 0"></i></span>
            <span class="num">{{ pct(r.pct) }}</span>
          </span>
        </td>
        <td class="n">{{ count(r.trips) }}</td>
        <td class="n">{{ perKm(r.kgPerKm) }}</td>
      </tr>
    </ng-template>
  `,
})
export class FiguresSectionComponent {
  readonly footprint = input<Footprint | null>(null);
  readonly footprintStatus = input<ResourceStatus>('idle');
  readonly footprintError = input<AppError | null>(null);
  readonly intensity = input<IntensityReport | null>(null);
  readonly intensityStatus = input<ResourceStatus>('idle');
  readonly intensityError = input<AppError | null>(null);
  /** Filas por desglose antes de agrupar el resto en «Otras» (más filas cuando la ventana es alta). */
  readonly topRows = input(TOP_BREAKDOWN_ROWS);
  readonly retryFootprint = output();
  readonly retryIntensity = output();
  /** Factores realmente aplicados en el periodo (para el bloque de metodología); `null` mientras llegan o si fallan: el bloque solo omite esa línea. */
  readonly factors = input<AppliedFactors | null>(null);
  /** Pide abrir la pestaña Metodología. */
  readonly openMethod = output();

  private readonly access = inject(AccessPolicy);
  protected readonly canUpload = computed(() => this.access.can('imports:create'));
  protected readonly coverageCaveat = COVERAGE_CAVEAT;
  protected readonly icons = ICONS;
  protected readonly originClass = originClass;
  protected readonly kg = formatKgCo2;
  protected readonly count = countText;
  protected readonly trips = tripsLabel;
  protected readonly perKm = kgPerKmText;
  protected readonly basisTag = distanceBasisTag;
  protected readonly approximate = isApproximateDistance;
  protected readonly pct = (p: number | null): string => (p === null ? '—' : percentText(p));
  protected readonly fuels = computed<readonly BreakdownRow[]>(() => (this.intensity() ? fuelRows(this.intensity() as IntensityReport, this.topRows()) : []));
  protected readonly configurations = computed<readonly BreakdownRow[]>(() => (this.intensity() ? configurationRows(this.intensity() as IntensityReport, this.topRows()) : []));

  /** Orígenes de mayor a menor peso: lo que domina el cálculo se lee primero; los de 0 % quedan al final y atenuados. */
  protected readonly buckets = computed(() => [...(this.footprint()?.dataOriginShare?.buckets ?? [])].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)));
  /** Tramos de la barra: el ancho es el `pct` del servidor (sin recalcular); lo que llega en `null` o en 0 no dibuja tramo. */
  protected readonly segments = computed(() => this.buckets().filter((b) => b.pct !== null && b.pct > 0).map((b) => ({ key: b.key, pct: b.pct as number })));
  protected readonly originText = computed(() => this.buckets().filter((b) => b.pct).map((b) => `${b.label} ${percentText(b.pct)}`).join(', '));

  protected readonly indicators = computed<readonly IndicatorView[]>(() => {
    const r = this.intensity();

    return r ? INTENSITY_KEYS.map((key) => indicatorView(key, r.intensity[key], r.intensity.definitions)) : [];
  });
  protected readonly comparison = computed<ComparisonView | null>(() => {
    const r = this.intensity();

    return r ? comparisonView(r.comparison, r.intensity.perKm) : null;
  });
  /** «Versión 1.0.0 · TTW (CO₂, no CO₂e)»: la referencia que acompaña a la huella; vacío si el servidor no la envía. */
  protected readonly methodText = computed(() => {
    const m = this.footprint()?.methodology;

    return m ? `Versión ${m.version} · ${m.scopeLabel}` : '';
  });
  /** El factor que más pesa (por kg) entre los aplicados: «Diésel 10,1800 kg CO₂/gal · UPME – FECOC 2016». Valor exacto del servidor. */
  private readonly mainFactor = computed(() => [...(this.factors()?.factors ?? [])].sort((a, b) => b.kgCo2 - a.kgCo2)[0] ?? null);
  protected readonly factorText = computed(() => {
    const f = this.mainFactor();

    if (!f) return '';

    const source = [f.sourceName, f.referenceYear].filter((p) => p !== null && p !== '').join(' ');

    return `${f.fuelName} ${factorValueText(f.value)} ${factorUnit({ unitLabel: f.unitLabel, unit: f.unit })}${source ? ` · ${source}` : ''}`;
  });
  protected readonly factorTitle = computed(() => {
    const f = this.mainFactor();

    return f ? [f.sourceDocument, factorLocation(f)].filter((p) => !!p && p !== '—').join(' · ') : null;
  });
  /** De dónde sale la mayor parte de la distancia: la fuente de más peso según el servidor, con su % (y «aproximada» solo si lo es). */
  protected readonly distanceText = computed(() => {
    const top = [...(this.intensity()?.distanceSources ?? [])].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0];

    return top ? `${top.label}${top.pct !== null ? ` · ${percentText(top.pct)}` : ''}` : '';
  });
  protected readonly fuelTakeaway = computed(() => topShareText(this.fuels()));
  protected readonly configurationTakeaway = computed(() => highestIntensityText(this.configurations()) ?? topShareText(this.configurations()));
  protected readonly tonnesCaption = computed(() => (this.intensity() ? `${formatTonnes(this.intensity()!.totals.tCo2)} t CO₂` : ''));
  protected readonly distanceValue = computed(() => (this.intensity() ? `${countText(this.intensity()!.totals.distanceKm)} km` : ''));
  protected readonly distanceCaption = computed(() => (this.intensity() ? `de ${tripsLabel(this.intensity()!.totals.tripsWithDistance)} con distancia válida` : ''));
  protected readonly cargoValue = computed(() => (this.intensity() ? `${formatTonnes(this.intensity()!.totals.cargoT)} t` : ''));
  protected readonly cargoCaption = computed(() => (this.intensity() ? `de ${tripsLabel(this.intensity()!.totals.tripsWithCargo)} con carga válida` : ''));

  /** Lo que aún no suma: pendientes y bloqueados (sin datos para calcular). Vacío si todo lo elegible está calculado. */
  protected readonly pendingNote = computed(() => {
    const c = this.footprint()?.inventoryCoverage;
    const waiting = c ? c.pendingTrips + c.blockedTrips : 0;

    return waiting > 0
      ? `Aún no se calcula ${tripsText(waiting)}: ${countText(c?.pendingTrips ?? 0)} pendientes de datos y ${countText(c?.blockedTrips ?? 0)} bloqueados. No están sumados en estas cifras.`
      : null;
  });
}
