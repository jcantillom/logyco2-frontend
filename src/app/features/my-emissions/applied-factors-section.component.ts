import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { AppliedFactor, AppliedFactors } from '../../domain/models/my-emissions';
import { formatKgCo2 } from '../../shared/ui/footprint.format';
import { factorUnit } from '../dashboard/methodology.view';
import { MySectionComponent } from './my-emissions-section.component';
import { NoteChipComponent } from './note-chip.component';
import { COMPACT_STYLES, SECTION_BODY_STYLES } from './my-emissions.styles';
import { factorLocation, factorValueText, mixedFactorFuels, percentText, safeUrl, tripsLabel } from './my-emissions.view';

/**
 * «Factores aplicados»: los factores de emisión que realmente usaron los viajes contabilizados del periodo (la copia guardada en cada viaje, no el valor vigente hoy),
 * con su fuente, documento, año, estado y cuánto pesan en viajes y kg. El valor se muestra exacto. Lo que el servidor no pudo cruzar con la tabla de factores
 * (`matched = false`) se marca «No identificado» y no muestra versión, tabla, página ni estado: nunca se inventan. Nunca se muestra la clave interna del combustible.
 */
@Component({
  selector: 'app-applied-factors-section',
  imports: [MySectionComponent, NoteChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SECTION_BODY_STYLES,
    COMPACT_STYLES,
    `
      .tw { display: block; }
      .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 8px; }
      .foot .note { flex: 1 1 280px; }
      .pager { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; font-size: 0.82rem; color: var(--c-text2); font-variant-numeric: tabular-nums; }
      .wide { display: none; }
      .nar { display: block; margin-top: 2px; font-size: 0.76rem; font-weight: 500; color: var(--c-mu); }
      .val { font-weight: 700; color: var(--c-head); }
      .unit { font-size: 0.78rem; color: var(--c-text2); white-space: nowrap; }
      @container (min-width: 860px) { .wide { display: table-cell; } .nar { display: none; } }
      @container (max-width: 520px) { .opt { display: none; } }
    `,
  ],
  template: `
    <app-me-section title="Factores aplicados" testId="section-factors" [status]="status()" [error]="error()" (retry)="retry.emit()">
      @if (data(); as d) {
        @if (d.factors.length === 0) {
          <p class="note" data-testid="factors-empty">Ningún viaje contabilizado usó un factor de emisión en este periodo.</p>
        } @else {
          <div class="tw" data-testid="factors">
            <table class="dt">
              <caption class="sr-only">Factores de emisión aplicados en el periodo</caption>
              <thead>
                <tr>
                  <th scope="col">Combustible</th>
                  <th scope="col" class="n">Factor</th>
                  <th scope="col" class="wide">Fuente</th>
                  <th scope="col" class="wide">Documento, tabla y página</th>
                  <th scope="col" class="n wide">Año de referencia</th>
                  <th scope="col">Estado</th>
                  <th scope="col" class="n opt">Viajes</th>
                  <th scope="col" class="n">kg CO₂</th>
                </tr>
              </thead>
              <tbody>
                @for (f of rows(); track $index) {
                  <tr [class.off]="!f.matched" [attr.data-testid]="'factor-row'">
                    <th scope="row">
                      {{ f.fuelName }}
                      <span class="nar">{{ sourceLine(f) }}</span>
                    </th>
                    <td class="n"><span class="val" data-testid="factor-value">{{ value(f.value) }}</span>{{ ' ' }}<span class="unit">{{ unit(f) }}</span></td>
                    <td class="wide">
                      @if (url(f); as href) { <a class="lnk" [href]="href" target="_blank" rel="noopener noreferrer">{{ f.sourceName ?? 'Fuente' }}<span class="sr-only"> (abre en una pestaña nueva)</span></a> } @else { {{ f.sourceName ?? '—' }} }
                    </td>
                    <td class="wide" data-testid="factor-document">{{ f.sourceDocument ?? '—' }}<span class="sub">{{ location(f) }}</span></td>
                    <td class="n wide">{{ f.referenceYear ?? '—' }}</td>
                    <td data-testid="factor-status">
                      @if (!f.matched) { <span class="tag warn" title="El factor guardado en estos viajes no coincide con la tabla de factores: no se puede confirmar su versión, tabla ni página.">No identificado</span> }
                      @else if (f.statusLabel) { <span class="tag" [class.ok]="f.status === 'ACTIVE'">{{ f.statusLabel }}</span> }
                      @else { — }
                    </td>
                    <td class="n opt">{{ trips(f.trips) }}<span class="sub">{{ pct(f.tripsPct) }}</span></td>
                    <td class="n">{{ kg(f.kgCo2) }}<span class="sub">{{ pct(f.kgPct) }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="foot">
            <p class="note" data-testid="factors-total"><b>Total:</b> {{ trips(d.totalTrips) }} · {{ kg(d.totalKgCo2) }} kg CO₂. {{ d.scope }}.</p>
            @if (mixed().length > 0) { <app-me-note label="Valores distintos del factor" tone="warn"><span data-testid="factors-mixed">En este periodo hay viajes calculados con valores distintos del factor de {{ mixed().join(', ') }}: se listan por separado y no se promedian.</span></app-me-note> }
            @if (hasUnmatched()) { <app-me-note label="«No identificado»"><span data-testid="factors-unmatched">«No identificado» indica viajes cuyo factor guardado no coincide con la tabla de factores (por ejemplo, viajes antiguos). Su versión, tabla, página y estado no se muestran porque no se pueden confirmar.</span></app-me-note> }
            @if (pages() > 1) {
              <nav class="pager" aria-label="Páginas de factores">
                <button type="button" class="btn btn-secondary btn-sm" data-testid="factors-prev" [disabled]="current() === 0" (click)="go(-1)">Anterior</button>
                <span role="status" data-testid="factors-page">{{ from() }}–{{ to() }} de {{ d.factors.length }}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-testid="factors-next" [disabled]="current() + 1 >= pages()" (click)="go(1)">Siguiente</button>
              </nav>
            }
          </div>
        }
      }
    </app-me-section>
  `,
})
export class AppliedFactorsSectionComponent {
  readonly data = input<AppliedFactors | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly retry = output();
  /** Factores por página: la vista no tiene scroll, así que se pagina según el alto disponible. */
  readonly pageSize = input(6);

  private readonly page = signal(0);
  protected readonly pages = computed(() => Math.max(1, Math.ceil((this.data()?.factors.length ?? 0) / this.pageSize())));
  protected readonly current = computed(() => Math.min(this.page(), this.pages() - 1));
  protected readonly rows = computed(() => (this.data()?.factors ?? []).slice(this.current() * this.pageSize(), (this.current() + 1) * this.pageSize()));
  protected readonly from = computed(() => this.current() * this.pageSize() + 1);
  protected readonly to = computed(() => Math.min((this.current() + 1) * this.pageSize(), this.data()?.factors.length ?? 0));

  constructor() {
    // Un periodo o un tamaño de página nuevos vuelven a la primera página.
    effect(() => {
      this.data();
      this.pageSize();
      this.page.set(0);
    });
  }

  protected go(step: number): void {
    this.page.set(Math.min(this.pages() - 1, Math.max(0, this.current() + step)));
  }

  protected readonly value = factorValueText;
  protected readonly location = factorLocation;
  protected readonly kg = formatKgCo2;
  protected readonly trips = tripsLabel;
  protected readonly pct = (p: number | null): string => (p === null ? '' : percentText(p));
  protected readonly unit = (f: AppliedFactor): string => factorUnit({ unitLabel: f.unitLabel, unit: f.unit });
  protected readonly url = (f: AppliedFactor): string | null => safeUrl(f.sourceUrl);
  protected readonly mixed = computed(() => mixedFactorFuels(this.data()?.factors ?? []));
  protected readonly hasUnmatched = computed(() => (this.data()?.factors ?? []).some((f) => !f.matched));
  /** Fuente, documento y año en una línea, para anchos donde esas columnas se ocultan. */
  protected readonly sourceLine = (f: AppliedFactor): string => [f.sourceName, f.sourceDocument, f.referenceYear].filter((p) => p !== null && p !== '').join(' · ') || '—';
}
