import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BatchPreviewRow, ManualUnit } from '../../domain/models/manual-trips';
import { PlaceField, TripBatchFacade } from './trip-batch.facade';
import { BATCH_MAX, GridColumn, fitRows, GridRow, RowState, cellProblems, missingOf, serverIssues } from './trip-batch.view';
import { QUALITY_TONE, candidateLabel, co2Display } from './trip-logbook.view';

/** Espacio que se deja bajo la cuadrícula para el paginador, el resumen fijo y el margen de la página. */
const FIT_BOTTOM_RESERVE = 24;
const FIT_DEBOUNCE_MS = 80;
/** Alto de una fila y de la cabecera mientras aún no hay filas que medir. */
const ROW_FALLBACK_PX = 50;
const HEADER_FALLBACK_PX = 28;
const FOOTER_FALLBACK_PX = 110;

/** Las celdas por las que se recorre con el teclado, en orden. */
const CORE_COLUMNS = ['plate', 'date', 'origin', 'destination', 'cargo', 'km'] as const;
const EXTRA_COLUMNS = ['consumption', 'efficiency'] as const;

interface RowView {
  readonly row: GridRow;
  readonly number: number;
  readonly state: RowState;
  readonly cells: Readonly<Partial<Record<GridColumn, string>>>;
  readonly message: string | null;
  readonly preview: BatchPreviewRow | undefined;
  readonly repeatsRow: number | undefined;
  readonly missing: string;
}

const LABELS: Readonly<Record<GridColumn, string>> = { plate: 'Placa', date: 'Fecha', origin: 'Origen', destination: 'Destino', cargo: 'Carga (t)', km: 'Km', consumption: 'Consumo', efficiency: 'Rendimiento' };

/**
 * «Varios»: cuadrícula con teclado primero para registrar hasta 25 viajes. Contenedor: el estado vive en `TripBatchFacade`.
 * Cabe en la pantalla sin scroll: las filas por página salen del alto disponible (como «Ajustar a la pantalla» de Viajes) y un paginador recorre las demás.
 */
@Component({
  selector: 'app-trip-batch',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; container-type: inline-size; --cell: 32px; --row: 50px; }
      .batch { display: grid; gap: 6px; }
      .top { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 16px; }
      .hint { margin: 0; font-size: 0.78rem; color: var(--c-text2); }
      kbd { padding: 0 5px; border: 1px solid var(--c-bd); border-radius: 5px; background: var(--c-s2); font: inherit; font-size: 0.72rem; font-weight: 650; color: var(--c-text2); }
      .link { padding: 0; border: 0; background: none; font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; }
      .notice { margin: 0; padding: 4px 9px; border-radius: 8px; background: var(--c-info-bg); color: var(--c-info); font-size: 0.8rem; }
      .sheet:focus { outline: none; }
      .sheet { display: grid; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); overflow: clip; }
      .rw { display: grid; grid-template-columns: 1.8rem minmax(5.4rem, 0.8fr) minmax(6.4rem, 0.9fr) minmax(0, 1.5fr) minmax(0, 1.5fr) minmax(3.6rem, 0.6fr) minmax(3.6rem, 0.6fr) minmax(9rem, 1.6fr) 4.2rem; align-items: start; gap: 6px; min-height: var(--row); box-sizing: border-box; padding: 4px 8px 0; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 60%, transparent); }
      .rw.head { align-items: center; min-height: 0; padding-block: 5px; background: var(--c-s2); font-size: 0.72rem; font-weight: 750; letter-spacing: 0.03em; text-transform: uppercase; color: var(--c-mu); }
      .rw.saved { background: color-mix(in srgb, var(--c-success-bg) 40%, var(--c-sf)); }
      .rw.extra { grid-column: 1 / -1; display: grid; grid-template-columns: 1.8rem minmax(0, 1fr) minmax(0, 1fr); min-height: 0; padding: 0; border: 0; }
      .n { align-self: center; font-size: 0.74rem; font-weight: 700; color: var(--c-mu); font-variant-numeric: tabular-nums; }
      .c { display: grid; gap: 1px; min-width: 0; align-content: start; }
      .c .input { width: 100%; box-sizing: border-box; min-height: var(--cell); padding-block: 2px; font-size: 0.84rem; }
      .c .input[aria-invalid='true'] { border-color: var(--c-danger); }
      .c .input:read-only, .c .input:disabled { background: transparent; border-color: transparent; color: var(--c-head); }
      .pair { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 4px; }
      .e { display: block; min-height: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.7rem; color: var(--c-danger); }
      .pick { width: 100%; min-height: 20px; padding: 0 4px; font-size: 0.72rem; }
      .st { display: grid; gap: 1px; min-width: 0; align-self: center; font-size: 0.76rem; color: var(--c-head); }
      .st .line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; min-width: 0; }
      .st .msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c-text2); }
      .st .bad { color: var(--c-danger); }
      .tag { padding: 0 7px; border-radius: 999px; font-size: 0.68rem; font-weight: 700; white-space: nowrap; }
      .tag.ok { background: var(--c-success-bg); color: var(--c-success); }
      .tag.info { background: var(--c-info-bg); color: var(--c-info); }
      .tag.warn { background: var(--c-warning-bg); color: var(--c-warning); }
      .tag.muted { background: var(--c-s3); color: var(--c-text2); }
      .kg { font-weight: 700; font-variant-numeric: tabular-nums; }
      .toggle { padding: 0 8px; min-height: 22px; border: 1px solid var(--c-warning); border-radius: 999px; background: var(--c-warning-bg); font: inherit; font-size: 0.7rem; font-weight: 700; color: var(--c-warning); cursor: pointer; }
      .toggle[aria-pressed='true'] { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-on-primary, var(--c-sf)); }
      .acts { display: inline-flex; gap: 2px; align-self: center; justify-self: end; }
      .ib { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--c-text2); cursor: pointer; }
      .ib:hover:not(:disabled) { background: var(--c-s3); color: var(--c-head); }
      .ib svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: 0.78rem; color: var(--c-text2); }
      .foot .grow { flex: 1 1 auto; }
      .pg { display: inline-flex; align-items: center; gap: 6px; }
      .pg .btn { min-height: 28px; padding: 0 10px; font-size: 0.8rem; }
      .strip { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .strip .sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 14px; flex: 1 1 auto; min-width: 0; font-size: 0.82rem; color: var(--c-text2); }
      .strip .sum b { font-size: 1rem; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .strip .sum .co2 { margin-left: auto; font-size: 0.84rem; }
      .strip .sum .co2 b { font-size: 1.15rem; }
      .strip .btn { min-height: 38px; padding: 0 18px; }
      .alert { margin: 0; padding: 6px 9px; font-size: 0.82rem; }
      .spin { display: inline-block; width: 12px; height: 12px; margin-right: 5px; vertical-align: -1px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
      @media (max-height: 760px) { :host { --cell: 28px; --row: 44px; } .batch { gap: 4px; } .hint { font-size: 0.74rem; } }
      @media (max-height: 700px) { :host { --cell: 26px; --row: 41px; } .strip { padding-block: 5px; } .strip .btn { min-height: 34px; } }
      @container (max-width: 820px) { .rw { grid-template-columns: 1.6rem minmax(5rem, 0.8fr) minmax(6rem, 0.9fr) minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(3.2rem, 0.5fr) minmax(3.2rem, 0.5fr) minmax(7rem, 1.3fr) 3.8rem; } }
    `,
  ],
  template: `
    <section class="batch" aria-label="Registrar varios viajes" data-testid="batch">
      <div class="top">
        <p class="hint" data-testid="batch-hint">Pega desde Excel o Sheets (<kbd>Ctrl</kbd>+<kbd>V</kbd>) con las columnas Placa, Fecha, Origen, Destino, Carga y Km. <kbd>Enter</kbd> baja a la fila siguiente.</p>
        <button type="button" class="link" data-testid="batch-extras" [attr.aria-pressed]="facade.extras()" (click)="facade.setExtras(!facade.extras())">{{ facade.extras() ? 'Menos columnas' : 'Más columnas' }}</button>
      </div>
      @if (facade.notice(); as n) { <p class="notice" role="note" data-testid="batch-notice">{{ n }}</p> }

      <div #grid class="sheet" role="grid" tabindex="-1" [attr.aria-rowcount]="facade.rows().length + 1" aria-label="Viajes por registrar" data-testid="batch-grid" (paste)="onPaste($event)" (keydown)="onKey($event)">
        <div class="rw head" role="row">
          <span role="columnheader" class="n" aria-label="Fila">#</span>
          <span role="columnheader">Placa</span>
          <span role="columnheader">Fecha</span>
          <span role="columnheader">Origen</span>
          <span role="columnheader">Destino</span>
          <span role="columnheader">Carga (t)</span>
          <span role="columnheader">Km</span>
          <span role="columnheader">Estado</span>
          <span role="columnheader"><span class="sr-only">Acciones</span></span>
        </div>
        @for (v of view(); track v.row.key) {
          <div class="rw" role="row" [class.saved]="v.state === 'saved'" [attr.aria-rowindex]="v.number + 1" [attr.data-state]="v.state" data-testid="batch-row">
            <span class="n" role="rowheader">{{ v.number }}</span>
            <div class="c" role="gridcell">
              <input class="input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" [attr.data-key]="v.row.key" data-col="plate" [attr.aria-label]="label('plate', v)" [attr.aria-invalid]="v.cells.plate ? 'true' : null" [attr.aria-describedby]="v.cells.plate ? errId(v, 'plate') : null" [value]="v.row.plate" [readOnly]="locked(v)" data-testid="cell-plate" (input)="facade.setText(v.row.key, 'plate', read($event))" />
              <span class="e" [id]="errId(v, 'plate')" [attr.title]="v.cells.plate ?? null" data-testid="err-plate">{{ v.cells.plate }}</span>
            </div>
            <div class="c" role="gridcell">
              <input class="input" type="text" inputmode="numeric" autocomplete="off" placeholder="dd/mm/aaaa" [attr.data-key]="v.row.key" data-col="date" [attr.aria-label]="label('date', v)" [attr.aria-invalid]="v.cells.date ? 'true' : null" [attr.aria-describedby]="v.cells.date ? errId(v, 'date') : null" [value]="v.row.dateText" [readOnly]="locked(v)" data-testid="cell-date" (input)="facade.setText(v.row.key, 'dateText', read($event))" (blur)="facade.commitDate(v.row.key)" />
              <span class="e" [id]="errId(v, 'date')" [attr.title]="v.cells.date ?? null" data-testid="err-date">{{ v.cells.date }}</span>
            </div>
            @for (field of places; track field) {
              <div class="c" role="gridcell">
                <input class="input" type="text" autocomplete="off" placeholder="Municipio" [attr.data-key]="v.row.key" [attr.data-col]="field" [attr.aria-label]="label(field, v)" [attr.aria-invalid]="v.cells[field] ? 'true' : null" [attr.aria-describedby]="v.cells[field] ? errId(v, field) : null" [value]="v.row[field].text" [readOnly]="locked(v)" [attr.data-testid]="'cell-' + field" (input)="facade.typePlace(v.row.key, field, read($event))" (blur)="facade.commitPlace(v.row.key, field)" />
                @if (v.row[field].state === 'ambiguous') {
                  <select class="input pick" [attr.aria-label]="'Elegir el municipio de ' + label(field, v)" [attr.data-key]="v.row.key" [attr.data-col]="field + '-pick'" [attr.data-testid]="'pick-' + field" (change)="facade.pickPlace(v.row.key, field, read($event))">
                    <option value="" selected>Elige cuál…</option>
                    @for (option of v.row[field].options; track option.code) { <option [value]="option.code">{{ option.label }}</option> }
                  </select>
                } @else {
                  <span class="e" [id]="errId(v, field)" [attr.title]="v.cells[field] ?? null" [attr.data-testid]="'err-' + field">{{ v.row[field].state === 'resolving' ? 'Buscando…' : v.cells[field] }}</span>
                }
              </div>
            }
            <div class="c" role="gridcell">
              <input class="input" type="text" inputmode="decimal" autocomplete="off" [attr.data-key]="v.row.key" data-col="cargo" [attr.aria-label]="label('cargo', v)" [attr.aria-invalid]="v.cells.cargo ? 'true' : null" [attr.aria-describedby]="v.cells.cargo ? errId(v, 'cargo') : null" [value]="v.row.cargo" [readOnly]="locked(v)" data-testid="cell-cargo" (input)="facade.setText(v.row.key, 'cargo', read($event))" />
              <span class="e" [id]="errId(v, 'cargo')" [attr.title]="v.cells.cargo ?? null" data-testid="err-cargo">{{ v.cells.cargo }}</span>
            </div>
            <div class="c" role="gridcell">
              <input class="input" type="text" inputmode="decimal" autocomplete="off" [attr.data-key]="v.row.key" data-col="km" [attr.aria-label]="label('km', v)" [attr.aria-invalid]="v.cells.km ? 'true' : null" [attr.aria-describedby]="v.cells.km ? errId(v, 'km') : null" [value]="v.row.km" [readOnly]="locked(v)" data-testid="cell-km" (input)="facade.setText(v.row.key, 'km', read($event))" />
              <span class="e" [id]="errId(v, 'km')" [attr.title]="v.cells.km ?? null" data-testid="err-km">{{ v.cells.km }}</span>
            </div>
            <div class="st" role="gridcell" data-testid="cell-status">
              @switch (v.state) {
                @case ('saved') {
                  <span class="line"><span class="tag ok">Guardado</span><b>{{ v.row.saved?.tripRef ?? '' }}</b></span>
                  <span class="line"><span class="kg">{{ savedKg(v.row) }}</span>@if (v.row.saved?.tripId; as id) { <a class="link" routerLink="/operaciones" [queryParams]="{ trip: id }" [attr.aria-label]="'Ver el viaje ' + (v.row.saved?.tripRef ?? '')" data-testid="batch-view">Ver</a> }</span>
                }
                @case ('ready') {
                  <span class="line"><span class="tag ok">Lista</span>@if (v.preview?.preview; as p) { <span [class]="'tag ' + tone(p.quality.code)" data-testid="row-quality">{{ p.quality.level }}</span> }</span>
                  <span class="msg" data-testid="row-kg">{{ previewKg(v) }}</span>
                }
                @case ('repeated') {
                  <span class="line"><span class="tag warn">Parece repetido</span></span>
                  <span class="line">
                    <button type="button" class="toggle" [attr.aria-pressed]="v.row.distinct" [attr.title]="repeatTitle(v)" [attr.aria-label]="'Es otro viaje distinto, fila ' + v.number" data-testid="row-distinct" (click)="facade.setDistinct(v.row.key, !v.row.distinct)">Es otro viaje distinto</button>
                    @if (v.repeatsRow) { <span class="msg">Repite la fila {{ v.repeatsRow }}</span> }
                  </span>
                }
                @case ('rejected') {
                  <span class="line"><span class="tag warn bad">Rechazada</span></span>
                  <span class="msg bad" [attr.title]="v.message ?? null" data-testid="row-message">{{ v.message ?? 'Revisa los datos marcados.' }}</span>
                }
                @case ('invalid') { <span class="msg" data-testid="row-message">Revisa los datos marcados.</span> }
                @case ('incomplete') { <span class="msg" data-testid="row-missing">Falta {{ v.missing }}</span> }
                @case ('checking') { <span class="msg" data-testid="row-checking"><span class="spin" aria-hidden="true"></span>Revisando…</span> }
              }
            </div>
            <span class="acts">
              <button type="button" class="ib" [attr.aria-label]="'Duplicar la fila ' + v.number" title="Duplicar fila" data-testid="row-duplicate" [disabled]="facade.saving() || !facade.canAdd() || v.state === 'saved'" (click)="facade.duplicateRow(v.row.key)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.copy" /></svg></button>
              <button type="button" class="ib" [attr.aria-label]="'Eliminar la fila ' + v.number" title="Eliminar fila" data-testid="row-delete" [disabled]="facade.saving()" (click)="removeRow(v)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.trash" /></svg></button>
            </span>
            @if (facade.extras()) {
              <div class="rw extra" role="presentation">
                <span class="n"></span>
                <div class="c" role="gridcell">
                  <div class="pair">
                    <input class="input" type="text" inputmode="decimal" autocomplete="off" placeholder="Consumo real" [attr.data-key]="v.row.key" data-col="consumption" [attr.aria-label]="label('consumption', v)" [attr.aria-invalid]="v.cells.consumption ? 'true' : null" [value]="v.row.consumption" [readOnly]="locked(v)" data-testid="cell-consumption" (input)="facade.setText(v.row.key, 'consumption', read($event))" />
                    <select class="input" [attr.aria-label]="'Unidad del consumo, fila ' + v.number" [attr.data-key]="v.row.key" data-col="consumption-unit" [disabled]="locked(v) || units(v.row, 'consumption').length === 0" [attr.title]="units(v.row, 'consumption').length === 0 ? 'La unidad depende del combustible del vehículo' : null" data-testid="cell-consumption-unit" (change)="facade.setUnit(v.row.key, 'consumptionUnit', read($event))">
                      <option value="" [selected]="!v.row.consumptionUnit">Unidad</option>
                      @for (u of units(v.row, 'consumption'); track u.value) { <option [value]="u.value" [selected]="u.value === v.row.consumptionUnit">{{ u.label }}</option> }
                    </select>
                  </div>
                  <span class="e" [attr.title]="v.cells.consumption ?? null" data-testid="err-consumption">{{ v.cells.consumption }}</span>
                </div>
                <div class="c" role="gridcell">
                  <div class="pair">
                    <input class="input" type="text" inputmode="decimal" autocomplete="off" placeholder="Rendimiento" [attr.data-key]="v.row.key" data-col="efficiency" [attr.aria-label]="label('efficiency', v)" [attr.aria-invalid]="v.cells.efficiency ? 'true' : null" [value]="v.row.efficiency" [readOnly]="locked(v)" data-testid="cell-efficiency" (input)="facade.setText(v.row.key, 'efficiency', read($event))" />
                    <select class="input" [attr.aria-label]="'Unidad del rendimiento, fila ' + v.number" [attr.data-key]="v.row.key" data-col="efficiency-unit" [disabled]="locked(v) || units(v.row, 'efficiency').length === 0" [attr.title]="units(v.row, 'efficiency').length === 0 ? 'La unidad depende del combustible del vehículo' : null" data-testid="cell-efficiency-unit" (change)="facade.setUnit(v.row.key, 'efficiencyUnit', read($event))">
                      <option value="" [selected]="!v.row.efficiencyUnit">Unidad</option>
                      @for (u of units(v.row, 'efficiency'); track u.value) { <option [value]="u.value" [selected]="u.value === v.row.efficiencyUnit">{{ u.label }}</option> }
                    </select>
                  </div>
                  <span class="e" [attr.title]="v.cells.efficiency ?? null" data-testid="err-efficiency">{{ v.cells.efficiency }}</span>
                </div>
              </div>
            }
          </div>
        }
      </div>

      <div class="foot" data-testid="batch-foot">
        <nav class="pg" aria-label="Páginas de filas">
          <button type="button" class="btn btn-ghost" data-testid="batch-prev" [disabled]="facade.page() === 0" (click)="facade.goToPage(facade.page() - 1)">Anterior</button>
          <span data-testid="batch-range" aria-live="polite">Filas {{ rangeText() }}</span>
          <button type="button" class="btn btn-ghost" data-testid="batch-next" [disabled]="facade.page() >= facade.pageCount() - 1" (click)="facade.goToPage(facade.page() + 1)">Siguiente</button>
        </nav>
        <button type="button" class="link" data-testid="batch-add" [disabled]="!facade.canAdd() || facade.saving()" (click)="facade.addRow()">{{ facade.canAdd() ? 'Agregar fila' : 'Máximo ' + max + ' filas' }}</button>
        <span class="grow"></span>
        @if (facade.draftSaved()) { <span data-testid="batch-draft">Borrador guardado <button type="button" class="link" data-testid="batch-discard" (click)="facade.discard()">Descartar borrador</button></span> }
      </div>

      @if (facade.saveError(); as e) { <p class="alert alert-danger" role="alert" data-testid="batch-error">{{ e.message }} Sus filas se conservan: puede reintentar sin duplicar.</p> }
      @if (facade.previewError(); as e) {
        <p class="alert alert-danger" role="alert" data-testid="batch-preview-error">No se pudieron revisar las filas: {{ e.message }} <button type="button" class="link" data-testid="batch-retry" (click)="facade.retryPreview()">Reintentar</button></p>
      }

      <div class="strip" data-testid="batch-strip">
        <div class="sum" role="status" aria-live="polite" aria-atomic="true">
          <span><b data-testid="count-ready">{{ facade.counts().ready }}</b> listas</span>
          <span><b data-testid="count-repeated">{{ facade.counts().repeated }}</b> repetidas</span>
          <span><b data-testid="count-rejected">{{ facade.counts().rejected }}</b> rechazadas</span>
          <span><b data-testid="count-pending">{{ facade.counts().pending }}</b> por completar</span>
          <span><b data-testid="count-total">{{ facade.counts().total }}</b> en total</span>
          @if (totalKg(); as kg) { <span class="co2" data-testid="batch-kg">{{ facade.counts().saved > 0 && facade.counts().ready === 0 ? 'Guardado' : 'Estimado' }}: <b>{{ kg }}</b> kg CO₂</span> }
        </div>
        @if (facade.counts().ready > 0 || facade.counts().saved === 0) {
          <button type="button" class="btn btn-primary" data-testid="batch-save" [disabled]="facade.saving() || !facade.canRegister() || facade.counts().ready === 0" [attr.aria-busy]="facade.saving()" (click)="facade.save()">@if (facade.saving()) { <span class="spin" aria-hidden="true"></span>Guardando… } @else { {{ facade.counts().ready === 1 ? 'Guardar 1 viaje' : 'Guardar ' + facade.counts().ready + ' viajes' }} }</button>
        } @else {
          <button type="button" class="btn btn-primary" data-testid="batch-restart" (click)="facade.startOver()">{{ facade.counts().total > facade.counts().saved ? 'Quitar los guardados' : 'Registrar otros viajes' }}</button>
        }
      </div>
    </section>
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="batch-live">{{ facade.announcement() }}</span>
  `,
})
export class TripBatchComponent {
  protected readonly facade = inject(TripBatchFacade);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');
  private readonly destroyRef = inject(DestroyRef);
  private fitTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly max = BATCH_MAX;
  protected readonly places: readonly PlaceField[] = ['origin', 'destination'];
  protected readonly icons = {
    copy: 'M8 8h11v11H8zM5 16V5h11',
    trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  };
  protected readonly tone = (code: keyof typeof QUALITY_TONE): string => QUALITY_TONE[code];

  protected readonly view = computed<readonly RowView[]>(() => {
    const [states, previews, notes] = [this.facade.states(), this.facade.previewRows(), this.facade.repeatNotes()];
    const offset = Math.min(this.facade.page(), this.facade.pageCount() - 1) * this.facade.pageSize();

    return this.facade.pageRows().map((row, index): RowView => {
      const preview = previews.get(row.clientRef);
      const server = serverIssues(row.saveError ?? (row.saved ? undefined : preview));
      const state = states.get(row.key) ?? 'blank';

      return { row, number: offset + index + 1, state, cells: { ...server.cells, ...cellProblems(row) }, message: row.saveError?.errorMessage ?? server.row, preview, repeatsRow: notes.get(row.key), missing: missingOf(row).join(', ') };
    });
  });
  protected readonly rangeText = computed(() => {
    const [total, size] = [this.facade.rows().length, this.facade.pageSize()];
    const start = Math.min(this.facade.page(), this.facade.pageCount() - 1) * size;

    return `${start + 1}–${Math.min(total, start + size)} de ${total}`;
  });
  protected readonly totalKg = computed(() => co2Display(this.facade.saveSummary()?.kgCo2 ?? this.facade.previewSummary()?.kgCo2 ?? null)?.kg ?? null);

  constructor() {
    this.facade.enter();

    // El foco va a la celda que pide la facade (fila nueva, fila duplicada, desplazamiento con el teclado).
    effect(() => {
      const request = this.facade.focusRequest();

      if (request) untracked(() => setTimeout(() => this.focusCell(request.key, request.column)));
    });

    // Las filas por página salen del alto disponible: se mide al cambiar el tamaño, el modo de columnas o las filas.
    effect(() => {
      void this.facade.extras();
      void this.facade.rows().length;
      untracked(() => this.measureSoon());
    });

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measureSoon());

    observer?.observe(document.body);
    window.addEventListener('resize', this.onResize);
    this.destroyRef.onDestroy(() => {
      observer?.disconnect();
      window.removeEventListener('resize', this.onResize);

      if (this.fitTimer !== null) clearTimeout(this.fitTimer);
    });
  }

  private readonly onResize = (): void => this.measureSoon();

  protected read(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected label(column: GridColumn, v: RowView): string {
    return `${LABELS[column]}, fila ${v.number}`;
  }

  protected errId(v: RowView, column: string): string {
    return `bt-${v.row.key}-${column}`;
  }

  /** Las filas ya guardadas no se editan. */
  protected locked(v: RowView): boolean {
    return v.state === 'saved' || this.facade.saving();
  }

  protected units(row: GridRow, kind: 'consumption' | 'efficiency'): readonly ManualUnit[] {
    return this.facade.unitsFor(row, kind);
  }

  protected previewKg(v: RowView): string {
    const result = v.preview?.preview?.result ?? v.preview?.result;

    if (!result) return '';

    return result.status === 'CALCULATED' ? `${co2Display(result.kgCo2)?.kg ?? '—'} kg CO₂` : (result.reasonLabel ? `Por completar: ${result.reasonLabel}` : 'Quedaría por completar');
  }

  protected savedKg(row: GridRow): string {
    const saved = row.saved;

    if (!saved) return '';

    return saved.calculated ? `${co2Display(saved.kgCo2)?.kg ?? '—'} kg CO₂` : 'Por completar';
  }

  protected repeatTitle(v: RowView): string {
    const candidate = v.preview?.repeatCandidates[0] ?? v.row.saveError?.repeatCandidates[0];

    return candidate ? `Se parece a ${candidateLabel(candidate)}` : 'Se parece a otro viaje de este envío';
  }

  protected removeRow(v: RowView): void {
    this.facade.removeRow(v.row.key);
  }

  /** Pegar varias celdas (tabuladores o saltos de línea) llena filas; pegar un solo valor escribe en la celda como siempre. */
  protected onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain') ?? '';

    if (!/[\t\n]/.test(text.replace(/\n$/, ''))) return;

    event.preventDefault();
    this.facade.paste(text);
  }

  /** Teclado: Enter y flechas arriba/abajo recorren las filas; las flechas laterales saltan de celda al llegar al borde del texto. */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const [key, column] = [target.dataset['key'], target.dataset['col']];

    if (!key || !column || event.altKey || event.ctrlKey || event.metaKey) return;

    const isInput = target instanceof HTMLInputElement;
    const columns = this.columns();

    if (event.key === 'Enter' && isInput) {
      event.preventDefault();
      this.commit(key, column);
      this.move(key, column, 1);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && isInput) {
      event.preventDefault();
      this.move(key, column, event.key === 'ArrowDown' ? 1 : -1);
    } else if (isInput && ((event.key === 'ArrowRight' && target.selectionStart === target.value.length && target.selectionEnd === target.value.length) || (event.key === 'ArrowLeft' && target.selectionStart === 0 && target.selectionEnd === 0))) {
      const next = columns[columns.indexOf(column as (typeof columns)[number]) + (event.key === 'ArrowRight' ? 1 : -1)];

      if (next) {
        event.preventDefault();
        this.facade.focus(key, next);
      }
    }
  }

  private columns(): readonly string[] {
    return this.facade.extras() ? [...CORE_COLUMNS, ...EXTRA_COLUMNS] : CORE_COLUMNS;
  }

  private commit(key: string, column: string): void {
    if (column === 'origin' || column === 'destination') this.facade.commitPlace(key, column);
    else if (column === 'date') this.facade.commitDate(key);
  }

  /** Mueve el foco `step` filas en la misma columna; pasada la última fila, agrega una (como una hoja de cálculo). */
  private move(key: string, column: string, step: number): void {
    const rows = this.facade.rows();
    const target = rows[rows.findIndex((row) => row.key === key) + step];

    if (target) {
      this.facade.showRow(target.key);
      this.facade.focus(target.key, column);
    } else if (step > 0) this.facade.addRow(column);
  }

  private focusCell(key: string, column: string): void {
    const cell = this.host.nativeElement.querySelector<HTMLInputElement>(`[data-key="${key}"][data-col="${column}"]`);

    cell?.focus();
    cell?.select?.();
  }

  // ------------------------------------------------------------------ ajustar a la pantalla

  private measureSoon(): void {
    if (this.fitTimer !== null) clearTimeout(this.fitTimer);

    this.fitTimer = setTimeout(() => this.measure(), FIT_DEBOUNCE_MS);
  }

  /** Cuántas filas caben entre la cuadrícula y el pie de la ventana, descontados el paginador y el resumen fijo. */
  measure(): void {
    const root = this.host.nativeElement;
    const grid = this.grid().nativeElement;
    const head = grid.querySelector<HTMLElement>('.rw.head');
    const first = grid.querySelector<HTMLElement>('.rw:not(.head):not(.extra)');
    const foot = root.querySelector<HTMLElement>('[data-testid="batch-foot"]');
    const strip = root.querySelector<HTMLElement>('[data-testid="batch-strip"]');
    const rowHeight = first?.offsetHeight ?? ROW_FALLBACK_PX;
    const footer = foot && strip ? foot.offsetHeight + strip.offsetHeight + 12 : FOOTER_FALLBACK_PX;
    const available = window.innerHeight - grid.getBoundingClientRect().top - footer - FIT_BOTTOM_RESERVE;

    this.facade.setPageSize(fitRows(available, head?.offsetHeight ?? HEADER_FALLBACK_PX, rowHeight));
  }
}
