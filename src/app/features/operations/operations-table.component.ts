import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { OperationTrip } from '../../domain/models/operations';
import { ICONS } from './operations.icons';
import { AUTO_RESOLVED_HINT, CONVERTED_FROM_KG, CONVERTED_FROM_KG_HINT, dayText, distanceText, fuelText, kgText, routePlaces, routeText, sharedTone, splitPlace, stateLabelText, tonsText, tripTone } from './operations.view';

/**
 * La tabla de resultados de «Viajes»: filas, esqueleto de carga y estado vacío. Presentacional: recibe lo que muestra y avisa qué fila se abrió o que se piden limpiar los filtros;
 * no sabe de facades. El ancho de la tabla responde a su propio contenedor (`container-type` en `.list`), así que se acomoda igual con o sin el panel de detalle.
 */
@Component({
  selector: 'app-operations-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .list { container-type: inline-size; padding: 0 12px; }
      .list.busy { opacity: 0.6; transition: opacity 0.15s; }
      table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.84rem; }
      th, td { padding: 0 8px; text-align: left; }
      thead th { height: 38px; border-bottom: 1px solid var(--c-bd); background: var(--c-s2); font-size: 0.76rem; font-weight: 700; line-height: 1.2; white-space: nowrap; color: var(--c-mute2); }
      thead th:first-child, td:first-child { padding-left: 12px; }
      thead th:last-child, td:last-child { padding-right: 12px; }
      th.c-date { width: 92px; } th.plate { width: 82px; } th.c-dist { width: 100px; } th.c-cargo { width: 84px; } th.c-fuel { width: 100px; } th.kgh { width: 134px; color: var(--c-head); } th.stateh { width: 156px; } th.acth { width: 52px; }
      td { height: 40px; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); vertical-align: middle; color: var(--c-head); transition: background-color 0.15s; }
      tbody tr:last-child td { border-bottom-color: transparent; }
      td:first-child { box-shadow: inset 3px 0 0 transparent; }
      tr.sel td { background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); }
      tr.sel td:first-child { box-shadow: inset 3px 0 0 var(--c-primary); }
      tbody tr:hover td { background: var(--c-row-hover); }
      .num { font-variant-numeric: tabular-nums; }
      th.num, td.num, th.c-fuel, td.c-fuel, th.stateh, td.stateCell, th.acth, td.act { text-align: center; }
      td.plate { font-weight: 700; white-space: nowrap; }
      td.c-date { white-space: nowrap; color: var(--c-mu); font-variant-numeric: tabular-nums; }
      td.kg { white-space: nowrap; font-weight: 700; font-size: 0.92rem; }
      td.o, td.d, td.route { overflow: hidden; }
      .mun, .dep { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.2; }
      .mun { font-weight: 600; }
      .dep { font-size: 0.78rem; color: var(--c-mu); }
      .arrow { color: var(--c-primary); font-weight: 700; margin-right: 4px; }
      .c-merged { display: none; }
      .state { display: grid; justify-items: center; gap: 4px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 700; white-space: nowrap; }
      .chip::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .chip.success { background: var(--c-success-bg); color: var(--c-success); }
      .chip.warning { background: var(--c-warning-bg); color: var(--c-warning); }
      .chip.danger { background: var(--c-danger-bg); color: var(--c-danger); }
      .chip.info { background: var(--c-info-bg); color: var(--c-info); }
      .conv { display: block; font-size: 0.68rem; font-weight: 600; color: var(--c-mu); line-height: 1.1; }
      .chip.small { font-size: 0.68rem; padding: 0 8px; }
      .eye { display: grid; place-items: center; width: 32px; height: 32px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-sf); color: var(--c-head); cursor: pointer; transition: background-color 0.15s, border-color 0.15s; }
      .eye:hover { background: var(--c-s2); border-color: var(--c-primary); }
      .eye:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .skel i { display: block; height: 12px; border-radius: 6px; background: linear-gradient(90deg, var(--c-s3) 25%, var(--c-s2) 50%, var(--c-s3) 75%); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
      @keyframes shimmer { to { background-position: -200% 0; } }
      .empty { display: grid; justify-items: center; gap: 6px; padding: 44px 16px; text-align: center; }
      .empty h2 { margin: 0; font-size: 1.05rem; color: var(--c-head); }
      .empty p { margin: 0; color: var(--c-text2); font-size: 0.9rem; }
      .empty svg { width: 40px; height: 40px; fill: none; stroke: var(--c-primary); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
      .lbl { display: none; }
      /* Con poco ancho (p. ej. con el panel de detalle abierto) se esconden primero Carga y Combustible, luego Distancia (el trayecto pasa a una sola columna de dos líneas) y por último Fecha; todo sigue en el detalle. Con menos de 480 px, cada viaje es una tarjeta de tres líneas. */
      @container (max-width: 999px) { .c-cargo { display: none; } }
      @container (max-width: 919px) { .c-fuel { display: none; } }
      @container (max-width: 799px) { .c-dist, .c-split { display: none; } .c-merged { display: table-cell; } th.plate { width: 76px; } th.kgh { width: 100px; white-space: normal; } th.stateh { width: 150px; } th.acth { width: 48px; } }
      @container (max-width: 619px) { .c-date { display: none; } }
      @container (max-width: 479px) {
        table, thead, tbody, tr, td { display: block; }
        thead { position: absolute; width: 1px; height: 1px; overflow: clip; clip-path: inset(50%); }
        .c-cargo, .c-split { display: none; }
        .c-fuel, .c-dist, .c-date, .c-merged { display: block; }
        tr { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 44px; grid-template-areas: 'date state state state' 'plate route route route' 'dist fuel kg act'; align-items: center; gap: 6px 10px; padding: 12px 8px; border-bottom: 1px solid var(--c-bd); }
        td, td:first-child { height: auto; padding: 0; border: 0; box-shadow: none; }
        td.c-date { grid-area: date; } td.stateCell { grid-area: state; justify-self: end; } td.plate { grid-area: plate; } td.route { grid-area: route; }
        td.dist { grid-area: dist; } td.c-fuel { grid-area: fuel; } td.kg { grid-area: kg; } td.act { grid-area: act; justify-self: end; }
        td.dist, td.c-fuel, td.kg, td.num, td.stateCell, td.act { text-align: left; }
        .state { justify-items: end; }
        td.dist .lbl, td.c-fuel .lbl, td.kg .lbl { display: block; font-size: 0.7rem; font-weight: 600; color: var(--c-mu); }
        td.c-date .lbl, td.plate .lbl, td.route .lbl, td.stateCell .lbl { position: absolute; width: 1px; height: 1px; overflow: clip; clip-path: inset(50%); display: block; }
        .mun, .dep { display: inline; white-space: normal; }
        .eye { width: 44px; height: 44px; }
        tr.sel td, tbody tr:hover td { background: none; }  /* en tarjeta el fondo va en la fila, no en cada celda */
        tr.sel { background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); box-shadow: inset 3px 0 0 var(--c-primary); }
        tbody tr { padding-inline: 8px; }
        tr.skel { display: grid; grid-template-areas: none; }
        tr.skel td { height: 12px; }
      }

    `,
  ],
  template: `
    <div class="list" [class.busy]="busy()" data-testid="trip-list">
      <table data-testid="trips-table" role="table">
        <caption class="sr-only">Viajes de la empresa</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" class="c-date">Fecha</th><th role="columnheader" scope="col" class="plate">Placa</th>
            <th role="columnheader" scope="col" class="c-split">Origen</th><th role="columnheader" scope="col" class="c-split">Destino</th><th role="columnheader" scope="col" class="c-merged">Origen → Destino</th>
            <th role="columnheader" scope="col" class="num c-dist">Distancia (km)</th><th role="columnheader" scope="col" class="num c-cargo">Carga (t)</th><th role="columnheader" scope="col" class="c-fuel">Combustible</th>
            <th role="columnheader" scope="col" class="num kgh">Emisiones (kg CO₂)</th><th role="columnheader" scope="col" class="stateh">Estado</th><th role="columnheader" scope="col" class="acth"><span class="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          @if (!loaded()) {
            @for (n of skeletonRows(); track n) { <tr class="skel" role="row" aria-hidden="true" data-testid="skeleton-row">@for (w of skeletonCells; track $index) { <td role="cell" [class.c-date]="$index === 0" [class.plate]="$index === 1" [class.c-split]="$index === 2 || $index === 3" [class.c-merged]="$index === 4" [class.c-dist]="$index === 5" [class.c-cargo]="$index === 6" [class.c-fuel]="$index === 7"><i [style.width.%]="w"></i></td> }</tr> }
          } @else {
            @for (t of items(); track t.id) {
              <tr role="row" [class.sel]="t.id === selectedId()" [attr.aria-current]="t.id === selectedId() ? 'true' : null" [attr.aria-label]="'Viaje ' + (t.tripId ?? t.plate ?? '')" data-testid="trip-row">
                <td role="cell" class="c-date"><span class="lbl">Fecha</span>{{ day(t.tripDate) }}</td>
                <td role="cell" class="plate"><span class="lbl">Placa</span>{{ t.plate ?? '—' }}@if (t.source === 'MANUAL') { <span class="dep manual" data-testid="manual-mark" title="Registrado manualmente">Manual</span> }</td>
                <td role="cell" class="o c-split" data-testid="origin">@let o = split(places(t)[0]);<span class="mun" [attr.title]="places(t)[0]">{{ o[0] }}</span>{{ ' ' }}<span class="dep">{{ o[1] }}</span></td>
                <td role="cell" class="d c-split" data-testid="destination">@let d = split(places(t)[1]);<span class="mun" [attr.title]="places(t)[1]">{{ d[0] }}</span>{{ ' ' }}<span class="dep">{{ d[1] }}</span></td>
                <td role="cell" class="route c-merged"><span class="lbl">Origen → Destino</span>
                  <span class="mun" [attr.title]="pathOf(t)">{{ places(t)[0] }}</span>{{ ' ' }}
                  <span class="dep"><span class="arrow" aria-hidden="true">→</span>{{ ' ' }}{{ places(t)[1] }}</span></td>
                <td role="cell" class="num dist c-dist"><span class="lbl">Distancia (km)</span>{{ km(t.distanceKm) }}</td>
                <td role="cell" class="num c-cargo"><span class="lbl">Carga (t)</span>{{ tons(t.cargoTon) }}@if (t.cargoConvertedFromKg) { <small class="conv" data-testid="cargo-converted" [attr.title]="convertedHint">de kg<span class="sr-only">: {{ convertedHint }}</span></small> }</td>
                <td role="cell" class="c-fuel"><span class="lbl">Combustible</span>{{ fuel(t.fuelType) }}</td>
                <td role="cell" class="num kg"><span class="lbl">Emisiones (kg CO₂)</span>{{ kg(t.kgCo2) }}</td>
                <td role="cell" class="stateCell"><span class="lbl">Estado</span>
                  <span class="state">
                    <span class="chip" [class]="'chip ' + tone(t)" [attr.title]="t.autoResolved ? autoTitle : t.reasonLabel" data-testid="state-chip">{{ stateText(t) }}</span>
                    @if (t.shared; as s) { <span class="chip small" [class]="'chip small ' + sharedToneOf(s.state)" data-testid="shared-chip">{{ s.label }}</span> }
                  </span>
                </td>
                <td role="cell" class="act"><button type="button" class="eye" data-testid="open-detail" [attr.aria-label]="'Ver el detalle del viaje ' + (t.tripId ?? t.plate ?? '')" aria-controls="trip-detail-title" (click)="opened.emit({ trip: t, event: $event })"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.eye" /></svg></button></td>
              </tr>
            }
          }
        </tbody>
      </table>
      @if (loaded() && items().length === 0) {
        <div class="empty" data-testid="empty-state">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="filtered() ? icons.search : icons.truck" /></svg>
          @if (filtered()) {
            <h2>Sin resultados</h2><p>Ningún viaje coincide con los filtros elegidos.</p>
            <button type="button" class="btn btn-secondary btn-sm" data-testid="clear-filters" (click)="filtersCleared.emit()">Limpiar filtros</button>
          } @else {
            <h2>Aún no hay viajes</h2><p>Cuando cargues un archivo con viajes, aparecerán aquí con su estado y sus emisiones.</p>
          }
        </div>
      }
    </div>
  `,
})
export class OperationsTableComponent {
  readonly items = input.required<readonly OperationTrip[]>();
  /** Ya llegó la primera página (si no, se muestra el esqueleto). */
  readonly loaded = input.required<boolean>();
  /** Se está refrescando la página sin vaciarla. */
  readonly busy = input(false);
  readonly selectedId = input<string | null>(null);
  readonly pageSize = input.required<number>();
  /** Hay filtros o una pestaña distinta de «Todos»: el estado vacío ofrece limpiarlos. */
  readonly filtered = input(false);
  readonly opened = output<{ readonly trip: OperationTrip; readonly event: Event }>();
  readonly filtersCleared = output<void>();

  protected readonly icons = ICONS;
  protected readonly skeletonRows = computed(() => Array.from({ length: this.pageSize() }, (_, i) => i + 1));
  protected readonly skeletonCells = [60, 50, 70, 70, 85, 45, 40, 55, 50, 70, 30];
  protected readonly day = dayText;
  protected readonly km = distanceText;
  protected readonly tons = tonsText;
  protected readonly convertedHint = `${CONVERTED_FROM_KG}. ${CONVERTED_FROM_KG_HINT}`;
  protected readonly kg = kgText;
  protected readonly fuel = fuelText;
  protected readonly sharedToneOf = sharedTone;
  protected readonly tone = (t: OperationTrip): string => tripTone(t.status, t.dedupStatus);
  protected readonly autoTitle = AUTO_RESOLVED_HINT;
  protected readonly stateText = (t: OperationTrip): string => stateLabelText(t.stateLabel, t.autoResolved);
  protected readonly split = splitPlace;
  protected readonly places = (t: OperationTrip): readonly [string, string] => routePlaces(t.origin, t.destination);
  protected readonly pathOf = (t: OperationTrip): string => routeText(t.origin, t.destination);
}
