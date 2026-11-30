import { ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';
import { BodyHeightDirective } from './body-height.directive';
import { AnalysisRow, ContributorDimension, EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { AnalysisTier, CONTRIBUTOR_ROWS, DIMENSIONS, ROW_PX, UNIT_T, deltaView, pctText, rowCapacity, rowLabel, tonnesText } from './emissions-analysis.view';

interface Item {
  readonly key: string;
  readonly rank: number | null;
  readonly name: string;
  readonly title: string;
  readonly tonnes: string;
  readonly share: string;
  readonly bar: number;
  readonly aria: string;
}

/**
 * «Top contribuyentes»: lista ordenada con barra, t CO₂ y participación, y un selector de dimensión (Ruta · Configuración · Combustible) que vuelve a pedir al servidor.
 * La barra mide kg frente al mayor de la lista (para comparar filas); la participación es sobre el total filtrado. Mientras llegan otros datos se conservan los
 * anteriores (atenuados y `aria-busy`). La fila «Otras» agrupa lo que el servidor no listó. Presentacional.
 */
@Component({
  selector: 'app-analysis-contributors',
  imports: [BodyHeightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      .sel { flex: none; min-height: 28px; padding: 0 8px; border: 1px solid var(--c-bd); border-radius: var(--radius-sm); background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.82rem; font-weight: 650; cursor: pointer; }
      .sel:hover { border-color: color-mix(in srgb, var(--c-primary) 55%, var(--c-sf)); }
      ol { display: flex; flex-direction: column; height: 100%; margin: 0; padding: 0; list-style: none; }
      li { flex: 1 1 0; min-height: var(--row, 25px); max-height: calc(var(--row, 25px) * 1.7); display: grid; grid-template-columns: 24px minmax(80px, 1.3fr) minmax(40px, 1fr) auto 52px; align-items: center; gap: 10px; min-width: 0; padding: 2px 0; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 60%, transparent); font-size: 0.86rem; }
      li:last-child { border-bottom: 0; }
      .rk { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 8px; background: var(--c-ok-soft); color: var(--c-accent); font-size: 0.78rem; font-weight: 750; font-variant-numeric: tabular-nums; }
      .rk.o { background: var(--c-s3); color: var(--c-text2); }
      .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--c-head); }
      li.other .nm { font-style: italic; font-weight: 500; color: var(--c-text2); }
      .trk { display: block; height: 7px; border-radius: 4px; background: var(--c-s3); overflow: hidden; }
      .trk b { display: block; height: 100%; min-width: 2px; border-radius: 4px; background: var(--c-primary); }
      li.other .trk b { background: color-mix(in srgb, var(--c-gray) 45%, var(--c-sf)); }
      .tv { text-align: right; font-weight: 700; color: var(--c-head); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .tv small { font-weight: 500; color: var(--c-text2); font-size: 0.74rem; }
      .sh { text-align: right; color: var(--c-text2); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .empty { margin: 0; font-size: 0.86rem; color: var(--c-mu); }
      .sk-body { display: block; height: 100%; min-height: 60px; }
      @container (max-width: 420px) { li { grid-template-columns: 24px minmax(70px, 1fr) auto 48px; } .trk { display: none; } }
    `,
  ],
  host: { '[class.tall]': "tier() === 'tall'", '[style.--row.px]': 'rowPx()' },
  template: `
    <section class="blk" aria-labelledby="ct-title" data-testid="contributors" [attr.aria-busy]="busy()">
      <div class="head">
        <h2 id="ct-title">Top contribuyentes</h2>
        <select class="sel" aria-label="Ver contribuyentes por" data-testid="dimension-select" (change)="dimensionChange.emit(asDimension($any($event.target).value))">
          @for (d of dimensions; track d.id) { <option [value]="d.id" [selected]="d.id === by()">Por {{ d.label.toLowerCase() }}</option> }
        </select>
      </div>
      <div class="body" appBodyHeight [class.busy]="busy()">
        @if (!analysis()) {
          <span class="skeleton sk-body" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span>
        } @else if (items().length === 0) {
          <p class="empty" data-testid="contributors-empty">Sin contribuyentes con estos filtros.</p>
        } @else {
          <ol data-testid="contributors-list">
            @for (it of items(); track it.key) {
              <li [class.other]="it.rank === null" data-testid="contributor" [attr.aria-label]="it.aria">
                <span class="rk" [class.o]="it.rank === null" aria-hidden="true">{{ it.rank ?? '…' }}</span>
                <span class="nm" [attr.title]="it.title">{{ it.name }}</span>
                <span class="trk" aria-hidden="true"><b [style.width.%]="it.bar"></b></span>
                <span class="tv">{{ it.tonnes }} <small>{{ unit }}</small></span>
                <span class="sh">{{ it.share }}</span>
              </li>
            }
          </ol>
        }
      </div>
    </section>
  `,
})
export class AnalysisContributorsComponent {
  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly by = input<ContributorDimension>('route');
  readonly tier = input<AnalysisTier>('normal');
  readonly busy = input(false);
  readonly dimensionChange = output<ContributorDimension>();

  private readonly bodyHeight = viewChild(BodyHeightDirective);
  protected readonly rowPx = computed(() => ROW_PX[this.tier()]);
  protected readonly dimensions = DIMENSIONS;
  protected readonly unit = UNIT_T;

  protected readonly items = computed<readonly Item[]>(() => {
    const a = this.analysis();

    if (!a) return [];

    const limit = rowCapacity(this.bodyHeight()?.height() ?? null, this.rowPx(), 0, CONTRIBUTOR_ROWS[this.tier()]);
    const rows = a.contributors.rows;
    const others = a.contributors.others;
    const kept = rows.slice(0, others && limit > 1 ? limit - 1 : limit);
    const max = Math.max(...kept.map((r) => r.kgCo2), others?.kgCo2 ?? 0, 1);
    // Lo que no cabe en pantalla se suma, con kg reales, a «Otros».
    const hidden = rows.slice(kept.length);
    const restKg = (others?.kgCo2 ?? 0) + hidden.reduce((sum, r) => sum + r.kgCo2, 0);
    const parts = [...(others ? [others.sharePct] : []), ...hidden.map((r) => r.sharePct)];
    const restShare = parts.some((p) => p === null) ? null : Math.round(parts.reduce<number>((sum, p) => sum + (p ?? 0), 0) * 10) / 10;
    const list: Item[] = kept.map((r, i) => this.item(r, i + 1, max));

    if (others || hidden.length > 0) {
      const name = others && others.count > 0 ? `Otros (${others.count + hidden.length})` : 'Otros';

      list.push({ key: 'OTHERS', rank: null, name, title: name, tonnes: tonnesText(restKg), share: pctText(restShare), bar: (restKg / max) * 100, aria: `${name}: ${tonnesText(restKg)} ${UNIT_T}, ${pctText(restShare)} del total` });
    }

    return list;
  });

  protected asDimension(value: string): ContributorDimension {
    return DIMENSIONS.find((d) => d.id === value)?.id ?? 'route';
  }

  private item(r: AnalysisRow, rank: number, max: number): Item {
    const delta = this.analysis()?.comparison.available ? deltaView(r.deltaPct) : null;

    return {
      key: r.key,
      rank,
      name: rowLabel(r),
      title: r.name,
      tonnes: tonnesText(r.kgCo2),
      share: pctText(r.sharePct),
      bar: Math.max((r.kgCo2 / max) * 100, 0),
      aria: `Puesto ${rank}: ${r.name}, ${tonnesText(r.kgCo2)} ${UNIT_T}, ${pctText(r.sharePct)} del total${delta ? `. ${delta.label}` : ''}`,
    };
  }
}
