import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { IntensityReport } from '../../domain/models/my-emissions';
import { formatCount } from '../../shared/ui/number-format';
import { ScopeBarComponent } from '../../shared/ui/scope/scope-bar.component';
import { SCOPE_NOTE, UNCLASSIFIED_HELP, hasScopeKg, hasUnclassified, scopeKgText, scopeRows } from '../../shared/ui/scope/scope.view';
import { MySectionComponent } from './my-emissions-section.component';
import { COMPACT_STYLES, SECTION_BODY_STYLES } from './my-emissions.styles';

/**
 * «Alcance»: el reparto de la huella del periodo por alcance GHG (Alcance 1 flota propia, Alcance 3 · categoría 4 transporte contratado y sin clasificar), con kg, viajes y porcentaje
 * de cada uno (barra apilada con globo y la tabla de datos como alternativa accesible). El alcance sale de la propiedad que la empresa declara de cada vehículo: sin declararla todo
 * queda «sin clasificar» y la sección lo explica y lleva a «Mis vehículos». También explica que el mismo viaje puede estar en el inventario de otra empresa con otro alcance sin ser
 * doble conteo. Todas las cifras salen del servidor (`by_scope` de la intensidad); presentacional.
 */
@Component({
  selector: 'app-scope-section',
  imports: [MySectionComponent, ScopeBarComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SECTION_BODY_STYLES,
    COMPACT_STYLES,
    `
      .body { display: grid; gap: 12px; }
      .pane { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); --scope-bar-h: 16px; }
      .pane h3 { margin: 0; font-size: 0.95rem; }
      .sw { display: inline-block; width: 10px; height: 10px; margin-right: 8px; border-radius: 3px; vertical-align: -1px; }
      .dt tbody th small { display: block; font-size: 0.8rem; font-weight: 500; color: var(--c-text2); }
      .dt tfoot th, .dt tfoot td { border-bottom: 0; border-top: 1px solid var(--c-bd); font-weight: 700; color: var(--c-head); }
      .dt tr.zero > * { color: var(--c-text2); }
      .cta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 8px 12px; border-radius: 12px; background: var(--c-warn-soft); box-shadow: inset 0 0 0 1px var(--c-dot-warning); }
      .cta p { margin: 0; min-width: 0; flex: 1 1 320px; font-size: 0.9rem; line-height: 1.4; color: var(--c-head); }
      .cta b { font-variant-numeric: tabular-nums; }
      .callout { display: flex; gap: 8px; margin: 0; padding: 8px 12px; border-radius: 12px; background: var(--c-s2); font-size: 0.85rem; line-height: 1.4; color: var(--c-text2); }
      .callout svg { flex: none; width: 16px; height: 16px; margin-top: 2px; fill: none; stroke: var(--c-accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .empty { display: grid; gap: 6px; padding: 8px 0; }
      .empty strong { color: var(--c-head); }
      @media (max-height: 859px) { .body { gap: 6px; } .pane { padding: 6px 12px; gap: 5px; } .dt tbody th small { display: none; } }
      @media (min-height: 960px) { .body { gap: 16px; } .pane { padding: 14px 18px; gap: 12px; } }
    `,
  ],
  template: `
    <app-me-section title="Alcance" testId="section-scope" [status]="status()" [error]="error()" (retry)="retry.emit()">
      @if (report(); as r) {
        @if (rows().length > 0 && withKg()) {
          <div class="body">
            <section class="pane" aria-labelledby="sc-h" data-testid="scope-pane">
              <h3 id="sc-h">Tu huella por alcance GHG</h3>
              <app-scope-bar [scope]="breakdown()!" />
              <div class="tw">
                <table class="dt" data-testid="scope-table">
                  <caption class="sr-only">Emisiones del periodo por alcance GHG</caption>
                  <thead><tr><th scope="col">Alcance</th><th scope="col" class="n">kg CO₂</th><th scope="col" class="n">Viajes</th><th scope="col" class="n">Participación</th></tr></thead>
                  <tbody>
                    @for (s of rows(); track s.scope) {
                      <tr [class.zero]="s.kg === 0 && s.trips === 0" [attr.data-testid]="'scope-row-' + s.scope">
                        <th scope="row"><i class="sw" [style.background]="s.color" aria-hidden="true"></i>{{ s.label }}<small>{{ s.hint }}</small></th>
                        <td class="n">{{ s.kgText }}</td>
                        <td class="n">{{ count(s.trips) }}</td>
                        <td class="n">{{ s.pctText }}</td>
                      </tr>
                    }
                  </tbody>
                  <tfoot>
                    <tr data-testid="scope-total"><th scope="row">Total</th><td class="n">{{ kg(r.totals.kgCo2) }}</td><td class="n">{{ count(r.totals.trips) }}</td><td class="n">100,0 %</td></tr>
                  </tfoot>
                </table>
              </div>
            </section>

            @if (unclassified()) {
              <div class="cta" role="note" data-testid="scope-cta">
                <p><b>{{ unclassifiedText() }}</b> {{ help }}</p>
                @if (canOpenVehicles()) { <a class="btn btn-primary btn-sm" routerLink="/vehiculos" data-testid="scope-cta-link">Declarar propiedad en Mis vehículos</a> }
              </div>
            }
            <p class="callout" data-testid="scope-note">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></svg>
              <span>{{ note }}</span>
            </p>
          </div>
        } @else {
          <div class="empty" data-testid="scope-empty">
            <strong>No hay emisiones por repartir en este periodo.</strong>
            <p class="note">Cuando haya viajes contabilizados, aquí verás cuánto corresponde a tu flota propia y cuánto a transporte contratado.</p>
          </div>
        }
      }
    </app-me-section>
  `,
})
export class ScopeSectionComponent {
  readonly report = input<IntensityReport | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly retry = output();

  private readonly access = inject(AccessPolicy);

  protected readonly breakdown = computed(() => this.report()?.byScope ?? null);
  protected readonly rows = computed(() => {
    const b = this.breakdown();

    return b ? scopeRows(b) : [];
  });
  protected readonly withKg = computed(() => hasScopeKg(this.breakdown()));
  protected readonly unclassified = computed(() => hasUnclassified(this.breakdown()));
  protected readonly unclassifiedText = computed(() => {
    const u = this.breakdown()?.unclassified;

    return u ? `${scopeKgText(u.kgCo2)} kg CO₂ (${formatCount(u.trips)} ${u.trips === 1 ? 'viaje' : 'viajes'}) están sin clasificar.` : '';
  });
  protected readonly canOpenVehicles = computed(() => this.access.can('vehicles:read'));
  protected readonly note = SCOPE_NOTE;
  protected readonly help = UNCLASSIFIED_HELP;
  protected readonly count = formatCount;
  protected readonly kg = scopeKgText;
}
