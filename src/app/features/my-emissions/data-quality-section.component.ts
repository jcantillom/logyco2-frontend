import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { Footprint } from '../../domain/models/footprint';
import { COVERAGE_CAVEAT, formatKgCo2 } from '../../shared/ui/footprint.format';
import { originClass } from '../dashboard/methodology.view';
import { CoverageRingComponent } from './coverage-ring.component';
import { MySectionComponent } from './my-emissions-section.component';
import { COMPACT_STYLES, SECTION_BODY_STYLES } from './my-emissions.styles';
import { countText, percentText, tripsLabel } from './my-emissions.view';

/**
 * «Calidad del dato», ordenada por las tres preguntas de quien lee la cifra: «¿qué tan confiable es?» (cobertura: calculados de elegibles, con el estado de cada viaje elegible),
 * «¿de dónde sale cada dato?» (origen del dato: barra y leyenda con el % y los viajes de cada origen, y lo que significa) y «¿qué me falta?» (lo que aún no suma, con el enlace a
 * donde se resuelve: Viajes pendientes para todos, la revisión de retenidos en Cargar información para quien puede cargar). Cierra con una sola nota de honestidad (dato declarado, no verificado; la cobertura es por
 * viajes). El servidor no clasifica la confianza (Alta/Media/…): no se inventa; solo hay cifras. Textos y porcentajes del servidor; presentacional.
 */
@Component({
  selector: 'app-data-quality-section',
  imports: [MySectionComponent, CoverageRingComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SECTION_BODY_STYLES,
    COMPACT_STYLES,
    `
      .body { container-type: inline-size; display: grid; gap: 10px; }
      .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .col { display: grid; align-content: start; gap: 10px; min-width: 0; }
      .pane { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .pane h3 { margin: 0; font-size: 0.95rem; }
      .pane h3 span { margin-left: 6px; font-weight: 500; color: var(--c-text2); }
      .conf { display: flex; align-items: center; gap: 16px; --ring: 88px; }
      .conf-info { display: grid; gap: 6px; min-width: 0; flex: 1 1 auto; }
      .conf-line { margin: 0; font-size: 0.95rem; color: var(--c-text2); font-variant-numeric: tabular-nums; }
      .conf-line b { color: var(--c-head); }
      .states { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
      .states li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; font-size: 0.9rem; }
      .states .sw { width: 10px; height: 10px; border-radius: 3px; background: var(--c-chart-2); }
      .states .pend .sw { background: var(--c-chart-6); }
      .states .blk .sw { background: var(--c-danger); }
      .states .tot { padding-top: 2px; border-top: 1px solid var(--c-bd); }
      .states .tot .sw { visibility: hidden; }
      .states b { font-variant-numeric: tabular-nums; color: var(--c-head); }
      .todo { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
      .todo li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; padding: 6px 10px; border-radius: 10px; background: var(--c-warn-soft); box-shadow: inset 0 0 0 1px var(--c-dot-warning); font-size: 0.9rem; color: var(--c-warning); }
      .todo li b { font-variant-numeric: tabular-nums; }
      .todo .lnk { font-size: 0.9rem; white-space: nowrap; }
      .done { margin: 0; padding: 6px 10px; border-radius: 10px; background: color-mix(in srgb, var(--c-chart-2) 14%, var(--c-sf)); font-size: 0.9rem; font-weight: 600; color: var(--c-head); }
      .out { margin: 0; font-size: 0.85rem; color: var(--c-text2); }
      .bar { display: flex; gap: 2px; height: 12px; border-radius: 6px; overflow: hidden; background: var(--c-s3); }
      .bar i { display: block; min-width: 3px; }
      .origins { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
      .origins li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: baseline; gap: 0 8px; font-size: 0.9rem; }
      .origins .sw { width: 10px; height: 10px; border-radius: 3px; align-self: center; }
      .origins b { color: var(--c-head); font-weight: 650; }
      .origins .fig { font-variant-numeric: tabular-nums; color: var(--c-head); font-weight: 650; text-align: right; }
      .origins .mean { grid-column: 2 / -1; font-size: 0.8rem; color: var(--c-text2); }
      .origins li.zero b, .origins li.zero .fig { font-weight: 500; color: var(--c-text2); }
      .origins li.zero .sw { opacity: 0.5; }
      .callout { display: flex; gap: 8px; margin: 0; padding: 8px 12px; border-radius: 12px; background: var(--c-s2); font-size: 0.85rem; line-height: 1.4; color: var(--c-text2); }
      .callout svg { flex: none; width: 16px; height: 16px; margin-top: 2px; fill: none; stroke: var(--c-accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .callout b { color: var(--c-head); }
      .o0 { background: var(--c-chart-7); } .o1 { background: var(--c-chart-2); } .o2 { background: var(--c-chart-1); } .o3 { background: var(--c-chart-3); } .o4 { background: var(--c-chart-6); }
      @media (max-height: 859px) { .body, .col { gap: 6px; } .pane { padding: 6px 12px; gap: 5px; } .origins { gap: 3px; } .origins li.zero { display: none; } .conf { --ring: 72px; } }
      @media (min-height: 960px) { .body, .col { gap: 14px; } .pane { padding: 14px 18px; gap: 12px; } .conf { --ring: 104px; } }
      @container (max-width: 760px) { .cols { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <app-me-section title="Calidad del dato" testId="section-quality" [status]="status()" [error]="error()" (retry)="retry.emit()">
      @if (footprint(); as f) {
        <div class="body">
          <div class="cols">
            <div class="col">
              <section class="pane" data-testid="quality-coverage" aria-labelledby="q-conf">
                <h3 id="q-conf">¿Qué tan confiable es tu cifra?</h3>
                @if (f.inventoryCoverage; as c) {
                  <div class="conf">
                    <app-coverage-ring [pct]="c.coveragePct" />
                    <div class="conf-info">
                      <p class="conf-line"><b data-testid="coverage-pct">{{ pct(c.coveragePct) }}</b> de los viajes elegibles están calculados</p>
                      <ul class="states" data-testid="quality-states">
                        <li><i class="sw" aria-hidden="true"></i><span>Calculados</span><b data-testid="coverage-calculated">{{ count(c.calculatedTrips) }}</b></li>
                        <li class="pend"><i class="sw" aria-hidden="true"></i><span>Pendientes de datos</span><b data-testid="coverage-pending">{{ count(c.pendingTrips) }}</b></li>
                        <li class="blk"><i class="sw" aria-hidden="true"></i><span>Bloqueados</span><b data-testid="coverage-blocked">{{ count(c.blockedTrips) }}</b></li>
                        <li class="tot"><i class="sw" aria-hidden="true"></i><span>Elegibles</span><b data-testid="coverage-eligible">{{ count(c.eligibleTrips) }}</b></li>
                      </ul>
                    </div>
                  </div>
                } @else {
                  <p class="note">El servidor no entregó la cobertura de este periodo.</p>
                }
              </section>

              <section class="pane" data-testid="quality-notes" aria-labelledby="q-todo">
                <h3 id="q-todo">¿Qué te falta?</h3>
                @if (f.inventoryCoverage; as c) {
                  @if (todo(); as items) {
                    <ul class="todo">
                      @for (t of items; track t.key) {
                        <li [attr.data-testid]="'quality-' + t.key">
                          <span><b>{{ t.count }}</b> {{ t.text }}</span>
                          @if (t.link; as link) { <a class="lnk" [routerLink]="link.path" [queryParams]="link.query" [attr.data-testid]="'quality-link-' + t.key">{{ link.label }}</a> }
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="done" data-testid="quality-complete">Todo lo elegible está calculado.</p>
                  }
                  @if (outside(); as out) { <p class="out" data-testid="quality-excluded">Fuera de la cobertura: {{ out }}.</p> }
                }
              </section>
            </div>

            <div class="col">
              <section class="pane" data-testid="quality-origin" aria-labelledby="q-origin">
                <h3 id="q-origin">¿De dónde sale cada dato?</h3>
                @if (f.dataOriginShare; as share) {
                  <div class="bar" role="img" [attr.aria-label]="'Origen del dato: ' + originText()">@for (b of share.buckets; track b.key) { @if (b.pct) { <i [class]="originClass(b.key)" [style.flex-grow]="b.pct"></i> } }</div>
                  <ul class="origins">
                    @for (b of buckets(); track b.key) {
                      <li [class.zero]="!b.pct" [attr.title]="b.meaning">
                        <i [class]="'sw ' + originClass(b.key)" aria-hidden="true"></i>
                        <b>{{ b.label }}</b>
                        <span class="fig">{{ pct(b.pct) }}<span class="sr-only">, </span> · {{ trips(b.trips) }}</span>
                        @if (b.pct) { <span class="mean" data-testid="quality-meaning">{{ b.meaning }}</span> }
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="note">El servidor no entregó el origen del dato de este periodo.</p>
                }
              </section>

              <p class="callout" data-testid="quality-honesty">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /></svg>
                <span>
                  @if (f.dataOriginShare; as share) { <b data-testid="quality-verification">{{ share.verification }}</b> }
                  Lo estimado no es medido. <span data-testid="quality-caveat">{{ caveat }}</span>
                </span>
              </p>
            </div>
          </div>
        </div>
      }
    </app-me-section>
  `,
})
export class DataQualitySectionComponent {
  readonly footprint = input<Footprint | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly retry = output();

  private readonly access = inject(AccessPolicy);
  private readonly canReview = computed(() => this.access.can('imports:create'));
  protected readonly caveat = COVERAGE_CAVEAT;
  protected readonly originClass = originClass;
  protected readonly count = countText;
  protected readonly trips = tripsLabel;
  protected readonly pct = percentText;

  /** Orígenes de mayor a menor peso (lo que domina se lee primero); los de 0 % quedan al final y atenuados. */
  protected readonly buckets = computed(() => [...(this.footprint()?.dataOriginShare?.buckets ?? [])].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)));
  protected readonly originText = computed(() => this.buckets().filter((b) => b.pct).map((b) => `${b.label} ${percentText(b.pct)}`).join(', '));

  /** Lo que falta para que todo lo elegible sume, con dónde se resuelve; `null` si no falta nada. Viajes pendientes lo ve quien ve la pantalla; la revisión de retenidos en Cargas, quien puede cargar. */
  protected readonly todo = computed(() => {
    const c = this.footprint()?.inventoryCoverage;

    if (!c) return null;

    const items: { key: string; count: string; text: string; link: { path: string; query: Record<string, string> | null; label: string } | null }[] = [];
    const pending = { path: '/operaciones', query: { view: 'pending' }, label: 'Ver viajes pendientes' };

    if (c.pendingTrips > 0) items.push({ key: 'pending', count: countText(c.pendingTrips), text: c.pendingTrips === 1 ? 'viaje pendiente de datos: aún no suma.' : 'viajes pendientes de datos: aún no suman.', link: pending });
    if (c.blockedTrips > 0) items.push({ key: 'blocked', count: countText(c.blockedTrips), text: c.blockedTrips === 1 ? 'viaje bloqueado: falta un dato para calcularlo.' : 'viajes bloqueados: falta un dato para calcularlos.', link: pending });
    if (c.excluded.heldTrips > 0) {
      items.push({
        key: 'held',
        count: countText(c.excluded.heldTrips),
        text: c.excluded.heldTrips === 1 ? 'viaje retenido por posible duplicado: no suma hasta que decidas.' : 'viajes retenidos por posible duplicado: no suman hasta que decidas.',
        link: this.canReview() ? { path: '/cargas', query: { revisar: 'duplicados' }, label: 'Resolver en Cargar información' } : null,
      });
    }

    return items.length > 0 ? items : null;
  });

  /** Duplicados y anulados: ya no cuentan (no son pendientes) y se dicen en una línea con sus kg. Vacío si no hay. */
  protected readonly outside = computed(() => {
    const c = this.footprint()?.inventoryCoverage;

    if (!c) return '';

    const parts: string[] = [];

    if (c.excluded.duplicateTrips > 0) parts.push(`${tripsLabel(c.excluded.duplicateTrips)} duplicados (${formatKgCo2(c.kg.duplicateKgCo2)} kg CO₂)`);
    if (c.excluded.voidedTrips > 0) parts.push(`${tripsLabel(c.excluded.voidedTrips)} anulados (${formatKgCo2(c.kg.voidedKgCo2)} kg CO₂)`);

    return parts.join(' · ');
  });
}
