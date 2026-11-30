import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterEveryRender, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { Initiative, InitiativeStatus, LeverCategory } from '../../domain/models/reduction';
import { InitiativeCardComponent } from './reduction-initiative-card.component';
import { InitiativeDetailComponent, TransitionRequest } from './reduction-initiative-detail.component';
import { InitiativeFormComponent } from './reduction-initiative-form.component';
import { InitiativeStartDialogComponent } from './reduction-initiative-start-dialog.component';
import { ReductionStateComponent } from './reduction-state.component';
import {
  ALL_STATUSES,
  BOARD_STATUSES,
  CARD_GAP_PX,
  CARD_PX,
  EVIDENCE_TEXT,
  INITIATIVE_STATUS_TEXT,
  InitiativeFilter,
  LIST_HEAD_PX,
  LIST_ROW_PX,
  SortDir,
  SortKey,
  TL_AXIS_PX,
  TL_ROW_PX,
  buildTimeline,
  clampPage,
  datesText,
  expectedKg,
  fallbackRegion,
  filterInitiatives,
  fitCount,
  groupLevers,
  isVersionConflict,
  leverCategory,
  leverName,
  pageCount,
  pageSlice,
  planBaselineKg,
  reductionNeededKg,
  shareOfBaseline,
  shareText,
  sortInitiatives,
  summarize,
  tonnesText,
  transitionBlock,
  CONFLICT_TEXT,
  DECLARED_NEEDS_ADMIN,
  DECLARED_NEEDS_ADMIN_SHORT,
  isUnacceptedDeclared,
  needsStartDate,
  readOnlyReason,
  todayBogota,
} from './reduction-initiatives.view';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';

type ViewMode = 'board' | 'timeline' | 'list';
type FormMode = { readonly kind: 'create'; readonly leverCode: string | null } | { readonly kind: 'edit'; readonly initiative: Initiative };

const VIEW_TEXT: Readonly<Record<ViewMode, string>> = { board: 'Tablero', timeline: 'Línea de tiempo', list: 'Lista' };
const VIEWS: readonly ViewMode[] = ['board', 'timeline', 'list'];
const DOT: Readonly<Record<InitiativeStatus, string>> = { IDEA: 'var(--c-gray-400)', PLANNED: 'var(--c-chart-6)', IN_PROGRESS: 'var(--c-primary)', COMPLETED: 'var(--c-secondary)', CANCELLED: 'var(--c-gray-300)' };

/**
 * «Iniciativas»: las medidas con que el plan llega a su meta. Resumen arriba (cuántas hay por estado, cuánto reducen en total y qué falta reestimar) y tres
 * vistas del mismo conjunto: Tablero (columnas por estado), Línea de tiempo (inicio, rampa y fin) y Lista (ordenable). Ninguna cifra se calcula aquí: la
 * reducción esperada de cada iniciativa la calcula el servidor con la fórmula de su palanca. No hay scroll: cada vista mide su región y muestra las filas o
 * tarjetas que caben, con paginación para el resto.
 */
@Component({
  selector: 'app-reduction-initiatives',
  imports: [InitiativeCardComponent, InitiativeDetailComponent, InitiativeFormComponent, InitiativeStartDialogComponent, ReductionStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 8px; min-height: 0; }
      .strip { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 6px 20px; flex: none; align-items: center; padding: 10px 16px; }
      .lbl { font-size: 0.76rem; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; color: var(--c-mu); }
      .hero { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .hero .line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
      .hero strong { font-size: 1.55rem; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .hero strong.nd { font-size: 1.1rem; color: var(--c-mu); }
      .hero .sub { font-size: 0.82rem; color: var(--c-mu); }
      .meter { display: flex; height: 8px; border-radius: 999px; overflow: hidden; background: var(--c-s3); }
      .meter .c { background: var(--c-primary); }
      .meter .p { background: var(--c-primary-200); }
      .counts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
      .counts li { display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: 4px 8px; border-radius: 10px; background: var(--c-bg); }
      .counts b { font-size: 1.15rem; line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .counts span { display: flex; align-items: center; gap: 5px; font-size: 0.75rem; color: var(--c-mu); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .counts i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dot); }
      .alerts { grid-column: 1 / -1; display: grid; gap: 4px; }
      .alerts .note { align-items: center; padding: 4px 10px; }
      .alerts .btn { margin-left: auto; flex: none; }
      .bar { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
      .bar .grow { flex: 1; }
      .toggle { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 28px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--c-bd); background: var(--c-sf); font-size: 0.82rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .toggle[aria-pressed='true'] { background: var(--c-ok-soft); color: var(--c-accent); border-color: var(--c-primary); }
      .toggle:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .content { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
      .content:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 8px; }
      /* Tablero */
      .board { display: grid; grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr)); gap: 10px; flex: 1 1 0; min-height: 0; }
      .col { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 8px; border-radius: 14px; background: color-mix(in srgb, var(--c-s3) 70%, var(--c-bg)); border: 1px solid var(--c-bd); }
      .col h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; height: 22px; font-size: 0.86rem; font-weight: 750; color: var(--c-head); }
      .col h3 i { width: 9px; height: 9px; border-radius: 50%; background: var(--dot); }
      .col h3 .n { margin-left: auto; padding: 0 8px; border-radius: 999px; background: var(--c-sf); font-size: 0.76rem; font-variant-numeric: tabular-nums; color: var(--c-text2); }
      .col-list { display: flex; flex-direction: column; gap: ${CARD_GAP_PX}px; flex: 1 1 0; min-height: 0; margin: 0; padding: 0; list-style: none; overflow: hidden; }
      .col-list .empty { padding: 10px 4px; font-size: 0.8rem; color: var(--c-mu); }
      .pager { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 6px; min-height: 30px; padding-top: 4px; font-size: 0.78rem; color: var(--c-mu); }
      .pager .btn { min-height: 26px; padding: 0 9px; }
      /* Línea de tiempo */
      .tl { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; padding: 8px 12px; }
      .tl-axis, .tl-row { display: grid; grid-template-columns: minmax(150px, 30%) minmax(0, 1fr); gap: 10px; align-items: center; }
      .tl-axis { flex: none; height: ${TL_AXIS_PX}px; border-bottom: 1px solid var(--c-bd); font-size: 0.75rem; color: var(--c-mu); }
      .track { position: relative; height: 100%; min-width: 0; }
      .tick { position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; }
      .tl-rows { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; margin: 0; padding: 0; list-style: none; overflow: hidden; }
      .tl-row { flex: none; height: ${TL_ROW_PX}px; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 60%, transparent); }
      .tl-row .open { all: unset; box-sizing: border-box; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.84rem; font-weight: 650; color: var(--c-head); cursor: pointer; }
      .tl-row .open:hover { color: var(--c-accent); }
      .tl-row .open:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .tl-row .open small { display: block; font-weight: 500; font-size: 0.75rem; color: var(--c-mu); overflow: hidden; text-overflow: ellipsis; }
      .tb { position: absolute; top: 9px; height: 16px; border-radius: 8px; background: var(--dot); overflow: hidden; }
      .tb .ramp { position: absolute; inset: 0 auto 0 0; background: repeating-linear-gradient(135deg, rgb(255 255 255 / 55%) 0 3px, transparent 3px 6px); }
      .tb.open { border-top-right-radius: 0; border-bottom-right-radius: 0; mask-image: linear-gradient(90deg, #000 70%, transparent); }
      .today { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px dashed var(--c-primary); }
      .tl-note { flex: none; margin: 4px 0 0; font-size: 0.78rem; color: var(--c-mu); }
      /* Lista */
      .list { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; padding: 8px 12px; }
      .table-wrap { flex: 1 1 0; min-height: 0; overflow: hidden; }
      table { width: 100%; border-collapse: collapse; font-size: 0.86rem; table-layout: fixed; }
      th, td { padding: 0 8px; text-align: left; border-bottom: 1px solid var(--c-bd); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      thead th { height: ${LIST_HEAD_PX}px; font-size: 0.76rem; font-weight: 700; color: var(--c-text2); }
      tbody tr { height: ${LIST_ROW_PX}px; }
      td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
      th button { all: unset; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; font: inherit; color: inherit; }
      th button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      td .open { all: unset; cursor: pointer; font-weight: 650; color: var(--c-head); }
      td .open:hover { color: var(--c-accent); }
      td .open:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .chip { display: inline-flex; align-items: center; gap: 5px; font-size: 0.8rem; }
      .chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--dot); }
      .stale-flag { margin-left: 6px; padding: 0 6px; border-radius: 999px; background: var(--c-warning-bg); color: var(--c-warning); font-size: 0.75rem; font-weight: 700; }
      /* Estado vacío */
      .empty-card { display: flex; flex-direction: column; gap: 10px; flex: 1 1 0; min-height: 0; justify-content: center; padding: 16px 22px; overflow: hidden; }
      .empty-card h2 { margin: 0; font-size: 1.25rem; }
      .empty-card p { margin: 0; max-width: 62ch; line-height: 1.45; color: var(--c-text2); }
      .levers { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 0; padding: 0; list-style: none; }
      .levers button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--c-bd); background: var(--c-sf); font-size: 0.82rem; font-weight: 600; color: var(--c-text2); cursor: pointer; }
      .levers button:hover { border-color: var(--c-primary); color: var(--c-accent); }
      .levers button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .group-label { margin: 6px 0 0; font-size: 0.78rem; font-weight: 700; color: var(--c-mu); }
      :host-context(.compact) .strip { padding: 6px 12px; }
      @media (max-width: 880px) { .strip { grid-template-columns: 1fr; } }
    `,
  ],
  template: `
    <app-reduction-state [status]="facade.initiatives.status()" [error]="facade.initiatives.error()" (retry)="facade.load()">
      <p class="sr-only" role="status" aria-live="polite" data-testid="announce">{{ announcement() }}</p>

      @if (conflictBanner()) {
        <p class="note warn" role="alert" data-testid="conflict-banner"><span>{{ conflictText }}</span><button type="button" class="btn btn-secondary btn-sm" data-testid="conflict-dismiss" (click)="facade.actionError.set(null)">Entendido</button></p>
      }

      @if (all().length === 0) {
        <section class="card empty-card" aria-labelledby="ini-empty-title" data-testid="initiatives-empty">
          <h2 id="ini-empty-title">Aún no tienes iniciativas</h2>
          <p>Una iniciativa es una medida concreta para bajar tus emisiones: qué haces, quién la lleva, cuándo y cuánto esperas reducir. Sin ellas, el plan no tiene cómo llegar a tu meta.</p>
          @if (canEdit()) {
            <div><button type="button" class="btn btn-primary" data-testid="new-initiative" (click)="openCreate(null)">Crear mi primera iniciativa</button></div>
          } @else {
            <p class="small muted" data-testid="empty-readonly">{{ archived() ? readOnly() : 'Tu rol solo permite ver el plan. Pide a un analista o a un administrador que cree la primera iniciativa.' }}</p>
          }
          @if (computable().length > 0) {
            <h3 class="group-label">Medidas que se calculan con tus viajes</h3>
            <ul class="levers" data-testid="levers-computable">@for (l of computable(); track l.code) { <li><button type="button" [disabled]="!canEdit()" (click)="openCreate(l.code)">{{ l.name }}</button></li> }</ul>
          }
          @if (manual().length > 0) {
            <h3 class="group-label">Tú declaras la cifra</h3>
            <ul class="levers" data-testid="levers-manual">@for (l of manual(); track l.code) { <li><button type="button" [disabled]="!canEdit()" (click)="openCreate(l.code)">{{ l.name }}</button></li> }</ul>
          }
          @if (declareOnly().length > 0) {
            <h3 class="group-label">Aún sin cálculo (puedes registrarlas como idea)</h3>
            <ul class="levers" data-testid="levers-declare">@for (l of declareOnly(); track l.code) { <li><button type="button" [disabled]="!canEdit()" (click)="openCreate(l.code)">{{ l.name }}</button></li> }</ul>
          }
        </section>
      } @else {
        <section class="card strip" aria-label="Resumen de iniciativas" data-testid="strip">
          <div class="hero">
            <span class="lbl">Reducción esperada comprometida</span>
            <div class="line">
              <strong [class.nd]="summary().committedKg === 0" data-testid="strip-committed">{{ committedText() }}</strong>
              <span class="sub" data-testid="strip-share">{{ committedShare() }}</span>
            </div>
            @if (needed() !== null) {
              <div class="meter" role="img" [attr.aria-label]="meterLabel()" data-testid="strip-meter"><span class="c" [style.width.%]="meter().committed"></span><span class="p" [style.width.%]="meter().planned"></span></div>
            }
            <span class="sub" data-testid="strip-planned">{{ plannedText() }}</span>
          </div>
          <ul class="counts" aria-label="Iniciativas por estado" data-testid="strip-counts">
            @for (s of boardStatuses; track s) { <li [style.--dot]="dot[s]"><b>{{ summary().counts[s] }}</b><span><i></i>{{ statusText[s] }}</span></li> }
          </ul>
          @if (summary().stale > 0 || summary().declaredPending > 0) {
            <div class="alerts">
              @if (summary().stale > 0) {
                <p class="note warn" data-testid="stale-alert">
                  <span>{{ staleText() }}</span>
                  <button type="button" class="btn btn-secondary btn-sm" data-testid="review-stale" (click)="reviewStale()">Revisar</button>
                </p>
              }
              @if (summary().declaredPending > 0) { <p class="note" data-testid="declared-alert"><span>{{ declaredText() }}</span></p> }
            </div>
          }
        </section>

        <div class="bar">
          <div class="seg" role="group" aria-label="Vista de las iniciativas">
            @for (v of views; track v) { <button type="button" [attr.aria-pressed]="view() === v" [attr.data-testid]="'view-' + v" (click)="setView(v)">{{ viewText[v] }}</button> }
          </div>
          @if (summary().stale > 0) { <button type="button" class="toggle" [attr.aria-pressed]="filter() === 'stale'" data-testid="filter-stale" (click)="toggleStale()">Por reestimar ({{ summary().stale }})</button> }
          @if (summary().counts.CANCELLED > 0 && view() !== 'timeline') {
            <button type="button" class="toggle" [attr.aria-pressed]="showCancelled()" data-testid="toggle-cancelled" (click)="showCancelled.set(!showCancelled())">Canceladas ({{ summary().counts.CANCELLED }})</button>
          }
          <span class="grow"></span>
          @if (canEdit()) { <button type="button" class="btn btn-primary btn-sm" data-testid="new-initiative" (click)="openCreate(null)">Nueva iniciativa</button> }
          @else { <span class="small muted" data-testid="readonly-note">Solo lectura: {{ archived() ? 'el plan está archivado y no admite cambios.' : 'tu rol no gestiona iniciativas.' }}</span> }
        </div>

        <div class="content" id="ini-content" tabindex="-1" #content>
          @if (visible().length === 0) {
            <section class="card" style="flex:1 1 0" data-testid="no-match"><p class="muted" style="margin:0">Ninguna iniciativa coincide con el filtro.</p></section>
          } @else {
            @switch (view()) {
              @case ('board') {
                <div class="board" role="group" aria-label="Tablero de iniciativas por estado" [style.--cols]="columns().length" data-testid="board">
                  @for (col of columns(); track col) {
                    <section class="col" [attr.aria-labelledby]="'col-' + col" [style.--dot]="dot[col]" [attr.data-testid]="'col-' + col">
                      <h3 [id]="'col-' + col"><i></i>{{ statusText[col] }} <span class="n">{{ byStatus()[col].length }}</span></h3>
                      <ul class="col-list" data-fit [attr.aria-labelledby]="'col-' + col">
                        @for (i of colItems(col); track i.id) {
                          <li><app-initiative-card [initiative]="i" [leverLabel]="name(i)" [category]="category(i)" [baselineKg]="baselineKg()" [tier]="frame.tier()" [canMove]="canEdit()" [blocked]="blockOf(i)" [blockedShort]="blockShortOf(i)" (open)="openDetail($event)" (move)="move($event.initiative, $event.status)" /></li>
                        } @empty { <li class="empty">Nada en este estado.</li> }
                      </ul>
                      <div class="pager">
                        @if (colPages(col) > 1) {
                          <span aria-live="polite">{{ colPage(col) + 1 }} de {{ colPages(col) }}</span>
                          <button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Anteriores en ' + statusText[col]" [disabled]="colPage(col) === 0" (click)="setColPage(col, colPage(col) - 1)">‹</button>
                          <button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Siguientes en ' + statusText[col]" [disabled]="colPage(col) >= colPages(col) - 1" (click)="setColPage(col, colPage(col) + 1)">›</button>
                        }
                      </div>
                    </section>
                  }
                </div>
              }
              @case ('timeline') {
                <section class="card tl" aria-label="Línea de tiempo de las iniciativas" data-testid="timeline">
                  @if (timeline(); as t) {
                    <div class="tl-axis" aria-hidden="true"><span></span><div class="track">@for (k of t.ticks; track $index) { <span class="tick" [style.left.%]="k.left">{{ k.label }}</span> }</div></div>
                    <ul class="tl-rows" data-fit>
                      @for (r of timelineRows(); track r.initiative.id) {
                        <li class="tl-row" [style.--dot]="dot[r.initiative.status]">
                          <button type="button" class="open" aria-haspopup="dialog" [attr.data-testid]="'tl-' + r.initiative.id" [title]="r.initiative.name + ' · ' + r.text" (click)="openDetail(r.initiative)">{{ r.initiative.name }}<small>{{ r.text }}</small></button>
                          <div class="track" aria-hidden="true">
                            @if (t.today !== null) { <span class="today" [style.left.%]="t.today"></span> }
                            <span class="tb" [class.open]="r.bar.open" [style.left.%]="r.bar.left" [style.width.%]="r.bar.width"><span class="ramp" [style.width.%]="r.bar.rampWidth"></span></span>
                          </div>
                        </li>
                      }
                    </ul>
                    <div class="pager">
                      @if (tlPages() > 1) {
                        <span aria-live="polite">{{ tlPage() + 1 }} de {{ tlPages() }}</span>
                        <button type="button" class="btn btn-secondary btn-sm" data-testid="tl-prev" [disabled]="tlPage() === 0" (click)="tlPageIdx.set(tlPage() - 1)">Anterior</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-testid="tl-next" [disabled]="tlPage() >= tlPages() - 1" (click)="tlPageIdx.set(tlPage() + 1)">Siguiente</button>
                      }
                    </div>
                    @if (t.undated.length > 0) { <p class="tl-note" data-testid="tl-undated">{{ t.undated.length === 1 ? '1 iniciativa no tiene fecha de inicio y no aparece aquí.' : t.undated.length + ' iniciativas no tienen fecha de inicio y no aparecen aquí.' }} Las barras con rayas son la rampa hasta el efecto pleno.</p> }
                    @else { <p class="tl-note">Las barras con rayas son la rampa hasta el efecto pleno; la línea punteada es hoy.</p> }
                  } @else {
                    <p class="muted" style="margin:0" data-testid="tl-empty">Ninguna iniciativa tiene fecha de inicio todavía. Ponle una para verla en la línea de tiempo.</p>
                  }
                </section>
              }
              @default {
                <section class="card list" aria-label="Lista de iniciativas" data-testid="list">
                  <div class="table-wrap" data-fit>
                    <table>
                      <caption class="sr-only">Iniciativas del plan; ordena con los encabezados.</caption>
                      <colgroup><col style="width:32%" /><col style="width:15%" /><col style="width:11%" /><col style="width:12%" /><col style="width:9%" /><col style="width:10%" /><col style="width:11%" /></colgroup>
                      <thead>
                        <tr>
                          <th scope="col" [attr.aria-sort]="ariaSort('name')"><button type="button" data-testid="sort-name" (click)="sortBy('name')">Iniciativa{{ arrow('name') }}</button></th>
                          <th scope="col">Palanca</th>
                          <th scope="col" [attr.aria-sort]="ariaSort('status')"><button type="button" data-testid="sort-status" (click)="sortBy('status')">Estado{{ arrow('status') }}</button></th>
                          <th scope="col" [attr.aria-sort]="ariaSort('owner')"><button type="button" data-testid="sort-owner" (click)="sortBy('owner')">Responsable{{ arrow('owner') }}</button></th>
                          <th scope="col" [attr.aria-sort]="ariaSort('start')"><button type="button" data-testid="sort-start" (click)="sortBy('start')">Inicio{{ arrow('start') }}</button></th>
                          <th scope="col" class="num" [attr.aria-sort]="ariaSort('kg')"><button type="button" data-testid="sort-kg" (click)="sortBy('kg')">Reducción{{ arrow('kg') }}</button></th>
                          <th scope="col">Evidencia</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (i of listRows(); track i.id) {
                          <tr [attr.data-testid]="'row-' + i.id">
                            <td><button type="button" class="open" aria-haspopup="dialog" [title]="i.name" (click)="openDetail(i)">{{ i.name }}</button>@if (i.estimateStale) { <span class="stale-flag">Por reestimar</span> }</td>
                            <td [title]="name(i)">{{ name(i) }}</td>
                            <td [style.--dot]="dot[i.status]"><span class="chip"><i></i>{{ statusText[i.status] }}</span></td>
                            <td [title]="i.ownerLabel || ''">{{ i.ownerLabel || '—' }}</td>
                            <td>{{ shortStart(i) }}</td>
                            <td class="num">{{ kgText(i) }}</td>
                            <td>{{ evidenceText[i.evidenceKind] }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  <div class="pager" data-testid="list-pager">
                    @if (listPages() > 1) {
                      <span aria-live="polite">{{ listRange() }}</span>
                      <button type="button" class="btn btn-secondary btn-sm" data-testid="list-prev" [disabled]="listPage() === 0" (click)="listPageIdx.set(listPage() - 1)">Anterior</button>
                      <button type="button" class="btn btn-secondary btn-sm" data-testid="list-next" [disabled]="listPage() >= listPages() - 1" (click)="listPageIdx.set(listPage() + 1)">Siguiente</button>
                    }
                  </div>
                </section>
              }
            }
          }
        </div>
      }

      @if (form(); as f) {
        <app-initiative-form
          [initiative]="f.kind === 'edit' ? f.initiative : null" [leverCode]="f.kind === 'create' ? f.leverCode : null" [levers]="levers()" [base]="base()" [baselineKg]="baselineKg()" [referencePct]="referencePct()"
          (closed)="form.set(null)" />
      }
      @if (detailInitiative(); as d) {
        <app-initiative-detail
          [initiative]="d" [detail]="detailData()" [levers]="levers()" [baselineKg]="baselineKg()" [perms]="perms()" [canEdit]="canEdit()" [readOnlyReason]="readOnly()" [saving]="facade.saving()" [error]="detailError()" [conflict]="conflict()"
          (closed)="closeDetail()" (edit)="editFromDetail($event)" (move)="onMove($event)" (reestimate)="reestimate($event)" />
      }
      @if (starting(); as s) {
        <app-initiative-start-dialog [initiative]="s" [today]="today" [accepts]="isUnacceptedDeclared(s)" [saving]="facade.saving()" [error]="startError()" (confirmed)="confirmStart($event)" (closed)="closeStart()" />
      }
    </app-reduction-state>
  `,
})
export class ReductionInitiativesComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected readonly boardStatuses = BOARD_STATUSES;
  protected readonly views = VIEWS;
  protected readonly viewText = VIEW_TEXT;
  protected readonly statusText = INITIATIVE_STATUS_TEXT;
  protected readonly evidenceText = EVIDENCE_TEXT;
  protected readonly dot = DOT;
  protected readonly conflictText = CONFLICT_TEXT;

  protected readonly view = signal<ViewMode>('board');
  protected readonly filter = signal<InitiativeFilter>('all');
  protected readonly showCancelled = signal(false);
  protected readonly sort = signal<{ key: SortKey; dir: SortDir }>({ key: 'status', dir: 'asc' });
  protected readonly colPages$ = signal<Readonly<Partial<Record<InitiativeStatus, number>>>>({});
  protected readonly listPageIdx = signal(0);
  protected readonly tlPageIdx = signal(0);
  protected readonly form = signal<FormMode | null>(null);
  protected readonly openId = signal<string | null>(null);
  /** La iniciativa para la que se pide la fecha de inicio («Poner en marcha»). */
  protected readonly startingId = signal<string | null>(null);
  protected readonly today = todayBogota();
  protected readonly isUnacceptedDeclared = isUnacceptedDeclared;
  protected readonly announcement = signal('');
  /** Alto (px) de la región que reparte cada vista, medido; 0 = aún no se midió. */
  protected readonly fitPx = signal(0);
  private readonly focusTarget = signal<{ id: string; status: InitiativeStatus } | null>(null);
  private readonly moving = signal<{ id: string; name: string; status: InitiativeStatus } | null>(null);

  protected readonly all = computed(() => this.facade.initiatives.data() ?? []);
  protected readonly levers = computed(() => this.facade.levers.data() ?? []);
  protected readonly canEdit = computed(() => this.facade.canManage() && this.facade.plan.data()?.status !== 'ARCHIVED');
  protected readonly archived = computed(() => this.facade.plan.data()?.status === 'ARCHIVED');
  protected readonly readOnly = computed(() => readOnlyReason(this.facade.plan.data()?.status, this.facade.canManage()));
  protected readonly perms = computed(() => ({ canManage: this.canEdit(), canApprove: this.facade.canApprove() }));
  protected readonly summary = computed(() => summarize(this.all()));
  protected readonly baselineKg = computed(() => {
    const plan = this.facade.plan.data();

    return plan ? planBaselineKg(plan) : null;
  });
  protected readonly needed = computed(() => {
    const plan = this.facade.plan.data();

    return plan ? reductionNeededKg(plan) : null;
  });
  protected readonly base = computed(() => {
    const plan = this.facade.plan.data();
    const preview = this.facade.preview.data();

    return plan?.baseline ?? (preview && plan && preview.year === plan.baselineYear ? preview.baseline : null);
  });
  protected readonly referencePct = computed(() => this.base()?.byOrigin.referenceEstimated.pct ?? null);

  protected readonly visible = computed(() => filterInitiatives(this.all(), this.filter(), this.showCancelled()));
  protected readonly columns = computed(() => (this.showCancelled() ? ALL_STATUSES : BOARD_STATUSES));
  protected readonly byStatus = computed(() => {
    const out: Record<InitiativeStatus, Initiative[]> = { IDEA: [], PLANNED: [], IN_PROGRESS: [], COMPLETED: [], CANCELLED: [] };

    for (const i of sortInitiatives(this.visible(), 'kg', 'desc', (x) => x.name)) out[i.status].push(i);

    return out;
  });

  /** Cuántas tarjetas caben por columna: lo medido; mientras no hay medida, lo que deja el alto del marco. */
  protected readonly cardsPerColumn = computed(() => fitCount((this.fitPx() > 0 ? this.fitPx() : fallbackRegion(this.frame.height())) + CARD_GAP_PX, CARD_PX[this.frame.tier()] + CARD_GAP_PX));
  protected readonly rowsPerPage = computed(() => fitCount((this.fitPx() > 0 ? this.fitPx() : fallbackRegion(this.frame.height())) - LIST_HEAD_PX, LIST_ROW_PX));
  protected readonly tlPerPage = computed(() => fitCount((this.fitPx() > 0 ? this.fitPx() : fallbackRegion(this.frame.height())) - TL_AXIS_PX, TL_ROW_PX));

  protected readonly sorted = computed(() => sortInitiatives(this.visible(), this.sort().key, this.sort().dir, (i) => this.name(i)));
  protected readonly listPages = computed(() => pageCount(this.sorted().length, this.rowsPerPage()));
  protected readonly listPage = computed(() => clampPage(this.listPageIdx(), this.sorted().length, this.rowsPerPage()));
  protected readonly listRows = computed(() => pageSlice(this.sorted(), this.listPage(), this.rowsPerPage()));

  protected readonly timeline = computed(() => buildTimeline(sortInitiatives(this.visible(), 'start', 'asc').filter((i) => i.status !== 'CANCELLED' || this.showCancelled())));
  protected readonly timelineAll = computed(() =>
    sortInitiatives(this.visible().filter((i) => i.startDate), 'start', 'asc').map((i) => ({ initiative: i, bar: this.timeline()!.bars.find((b) => b.id === i.id)!, text: `${datesText(i)} · ${this.kgText(i)}` })),
  );
  protected readonly tlPages = computed(() => pageCount(this.timelineAll().length, this.tlPerPage()));
  protected readonly tlPage = computed(() => clampPage(this.tlPageIdx(), this.timelineAll().length, this.tlPerPage()));
  protected readonly timelineRows = computed(() => (this.timeline() ? pageSlice(this.timelineAll(), this.tlPage(), this.tlPerPage()) : []));

  protected readonly declareOnly = computed(() => this.levers().filter((l) => !l.computable || l.formulaType === 'NOT_COMPUTABLE_V1'));
  protected readonly manual = computed(() => this.levers().filter((l) => l.computable && l.formulaType === 'MANUAL_KG'));
  protected readonly computable = computed(() => groupLevers(this.levers().filter((l) => l.computable && l.formulaType !== 'NOT_COMPUTABLE_V1' && l.formulaType !== 'MANUAL_KG')).flatMap((g) => g.levers));

  protected readonly conflict = computed(() => isVersionConflict(this.facade.actionError()));
  protected readonly conflictBanner = computed(() => this.conflict() && !this.openId() && !this.form() && !this.startingId());
  protected readonly detailError = computed(() => {
    const e = this.facade.actionError();

    return e && this.openId() && !this.startingId() ? e.message : null;
  });
  protected readonly starting = computed(() => {
    const id = this.startingId();

    return id ? (this.all().find((i) => i.id === id) ?? null) : null;
  });
  protected readonly startError = computed(() => {
    const e = this.facade.actionError();

    return e && this.startingId() ? (this.conflict() ? CONFLICT_TEXT : e.message) : null;
  });
  protected readonly detailInitiative = computed(() => {
    const id = this.openId();

    return id ? (this.all().find((i) => i.id === id) ?? null) : null;
  });
  protected readonly detailData = computed(() => {
    const d = this.facade.selectedInitiative.data();

    return d && d.id === this.openId() ? d : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    this.facade.loadCatalog();
    afterNextRender(() => this.observe(destroyRef));
    // Cada vista se mide cuando se dibuja (el tablero, la tabla y la línea de tiempo aparecen después de los datos).
    afterEveryRender(() => {
      this.measure();
      this.settleFocus();
    });

    // Terminó de guardar un cambio de estado: avisa a quien usa lector de pantalla y deja el foco en la tarjeta que se movió.
    effect(() => {
      const saving = this.facade.saving();

      untracked(() => {
        const move = this.moving();

        if (!move || saving) return;

        this.moving.set(null);
        if (this.facade.actionError()) return;

        this.announcement.set(`«${move.name}» pasó a ${INITIATIVE_STATUS_TEXT[move.status]}.`);
        this.openId.set(null);
        this.startingId.set(null);
        // La tarjeta aparece en su nueva columna cuando llega la lista vigente: el foco se pone entonces.
        this.focusTarget.set({ id: move.id, status: move.status });
      });
    });

  }

  protected name = (i: Initiative): string => leverName(this.levers(), i.leverCode);
  protected category = (i: Initiative): LeverCategory => leverCategory(this.levers(), i.leverCode);
  protected blockOf = (i: Initiative): string | null => {
    const next = i.status === 'IDEA' ? 'PLANNED' : i.status === 'PLANNED' ? 'IN_PROGRESS' : i.status === 'IN_PROGRESS' ? 'COMPLETED' : null;

    return next ? transitionBlock(i, next, this.perms()) : null;
  };
  protected kgText = (i: Initiative): string => (expectedKg(i) === null ? 'n/d' : `−${tonnesText(expectedKg(i))}`);
  protected shortStart = (i: Initiative): string => (i.startDate ? datesText({ startDate: i.startDate, endDate: null }).replace('desde ', '') : '—');

  protected committedText(): string {
    const s = this.summary();

    return s.counts.IN_PROGRESS + s.counts.COMPLETED === 0 ? 'Aún no hay medidas en marcha' : s.committedKg === 0 ? 'Sin cifra todavía' : `−${tonnesText(s.committedKg)}`;
  }

  protected committedShare(): string {
    const s = this.summary();
    const share = shareText(shareOfBaseline(s.committedKg, this.baselineKg()));

    return share && s.committedKg > 0 ? `${share} de tu línea base` : 'Suma de las estimaciones, sin descontar alcances compartidos.';
  }

  protected plannedText(): string {
    const s = this.summary();
    const base = s.plannedKg > 0 ? `Con lo planificado: −${tonnesText(s.committedKg + s.plannedKg)} (${shareText(shareOfBaseline(s.committedKg + s.plannedKg, this.baselineKg())) || 'sin base'}).` : 'No hay medidas planificadas con cifra.';

    return `${base} Suma de estimaciones; el efecto combinado está en Escenarios.`;
  }

  protected readonly meter = computed(() => {
    const need = this.needed();
    const s = this.summary();

    if (!need || need <= 0) return { committed: 0, planned: 0 };

    const committed = Math.min(100, (s.committedKg / need) * 100);

    return { committed, planned: Math.min(100 - committed, (s.plannedKg / need) * 100) };
  });
  protected meterLabel(): string {
    const m = this.meter();

    return `Las medidas en marcha cubren ${shareText(m.committed) || '0 %'} de lo que falta para tu meta; con las planificadas, ${shareText(m.committed + m.planned) || '0 %'}.`;
  }

  protected staleText(): string {
    const n = this.summary().stale;

    return `${n === 1 ? '1 estimación quedó' : n + ' estimaciones quedaron'} por reestimar: tu línea base cambió y esas cifras ya no son las de hoy.`;
  }

  protected declaredText(): string {
    const n = this.summary().declaredPending;

    return `${n === 1 ? '1 medida declarada espera' : n + ' medidas declaradas esperan'} la aceptación de un administrador: no suma${n === 1 ? '' : 'n'} al plan.`;
  }

  protected setView(v: ViewMode): void {
    this.view.set(v);
    this.fitPx.set(0);
    afterNextRender(() => this.measure(), { injector: this.injector });
  }

  protected toggleStale(): void {
    this.filter.update((f) => (f === 'stale' ? 'all' : 'stale'));
    this.colPages$.set({});
    this.listPageIdx.set(0);
    this.tlPageIdx.set(0);
  }

  protected reviewStale(): void {
    this.filter.set('stale');
    this.setView('list');
    this.listPageIdx.set(0);
    this.announcement.set('Mostrando las iniciativas por reestimar.');
  }

  protected sortBy(key: SortKey): void {
    this.sort.update((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'kg' ? 'desc' : 'asc' }));
    this.listPageIdx.set(0);
  }
  protected ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    const s = this.sort();

    return s.key === key ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }
  protected arrow(key: SortKey): string {
    const s = this.sort();

    return s.key === key ? (s.dir === 'asc' ? ' ↑' : ' ↓') : '';
  }

  protected listRange(): string {
    const per = this.rowsPerPage();
    const from = this.listPage() * per + 1;

    return `${from}–${Math.min(from + per - 1, this.sorted().length)} de ${this.sorted().length}`;
  }

  protected colItems(status: InitiativeStatus): Initiative[] {
    return pageSlice(this.byStatus()[status], this.colPage(status), this.cardsPerColumn());
  }
  protected colPages(status: InitiativeStatus): number {
    return pageCount(this.byStatus()[status].length, this.cardsPerColumn());
  }
  protected colPage(status: InitiativeStatus): number {
    return clampPage(this.colPages$()[status] ?? 0, this.byStatus()[status].length, this.cardsPerColumn());
  }
  protected setColPage(status: InitiativeStatus, page: number): void {
    this.colPages$.update((p) => ({ ...p, [status]: page }));
  }

  protected openCreate(leverCode: string | null): void {
    this.focusTarget.set(null);
    this.loadBaseIfNeeded();
    this.form.set({ kind: 'create', leverCode });
  }

  protected editFromDetail(initiative: Initiative): void {
    this.closeDetail();
    this.loadBaseIfNeeded();
    this.form.set({ kind: 'edit', initiative });
  }

  protected openDetail(initiative: Initiative): void {
    this.focusTarget.set(null);
    this.openId.set(initiative.id);
    this.facade.openInitiative(initiative.id);
  }

  protected closeDetail(): void {
    this.openId.set(null);
    this.facade.closeInitiative();
  }

  protected blockShortOf = (i: Initiative): string | null => (this.blockOf(i) === DECLARED_NEEDS_ADMIN ? DECLARED_NEEDS_ADMIN_SHORT : null);

  protected move(initiative: Initiative, status: InitiativeStatus, note?: string): void {
    if (transitionBlock(initiative, status, this.perms())) return;

    // Falta la fecha de inicio: no es un callejón, se pide aquí mismo y se guarda junto con el cambio de estado.
    if (needsStartDate(initiative, status)) {
      this.focusTarget.set(null);
      this.facade.actionError.set(null);
      this.startingId.set(initiative.id);
      return;
    }

    this.moving.set({ id: initiative.id, name: initiative.name, status });
    this.facade.transitionInitiative(initiative.id, note ? { status, note } : { status });
  }

  protected confirmStart(date: string): void {
    const initiative = this.starting();

    if (!initiative || this.facade.saving()) return;

    this.moving.set({ id: initiative.id, name: initiative.name, status: 'IN_PROGRESS' });
    this.facade.startInitiative(initiative, date);
  }

  protected closeStart(): void {
    this.startingId.set(null);
    if (!this.facade.saving()) this.facade.actionError.set(null);
  }

  protected onMove(request: TransitionRequest): void {
    this.move(request.initiative, request.status, request.note);
  }

  /** Vuelve a calcular con los mismos datos: el servidor reestima con la línea base vigente. */
  protected reestimate(initiative: Initiative): void {
    this.facade.updateInitiative(initiative.id, { rowVersion: initiative.rowVersion, inputs: initiative.inputs, scopeFilter: initiative.scopeFilter });
  }

  /** Para el borrador: la huella en vivo del año base da los combustibles del alcance. */
  private loadBaseIfNeeded(): void {
    const plan = this.facade.plan.data();

    if (plan && !plan.baseline && this.facade.preview.data()?.year !== plan.baselineYear) this.facade.loadPreview(plan.baselineYear);
  }

  /** Deja el foco en la tarjeta que se movió: si su columna la muestra en otra página, la trae; si aún no llegó, espera al siguiente dibujo. */
  private settleFocus(): void {
    const target = this.focusTarget();

    if (!target) return;

    const card = this.host.querySelector<HTMLElement>(`[data-testid="col-${target.status}"] [data-card-id="${target.id}"] .open`);

    if (card) {
      this.focusTarget.set(null);
      card.focus();
      return;
    }

    const index = this.byStatus()[target.status].findIndex((i) => i.id === target.id);

    if (index >= 0) this.setColPage(target.status, Math.floor(index / this.cardsPerColumn()));
    else if (this.view() !== 'board') this.focusTarget.set(null);
  }

  private measure(): void {
    const region = this.host.querySelector<HTMLElement>('[data-fit]');

    this.fitPx.set(region ? region.clientHeight : 0);
  }

  private observe(destroyRef: DestroyRef): void {
    this.measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => this.measure());

    observer.observe(this.host);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
