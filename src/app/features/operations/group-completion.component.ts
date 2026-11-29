import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CompletionGroup, CompletionGroupKind } from '../../domain/models/completion-groups';
import { VehiclesFacade } from '../vehicles/vehicles.facade';
import { FUEL_OPTIONS } from '../vehicles/vehicles.labels';
import { VehicleEfficiencyDialogComponent } from '../vehicles/vehicle-efficiency-dialog.component';
import { GroupCompletionFacade } from './group-completion.facade';
import { ACTION_LABELS, EMPTY_TEXT, GROUP_HELPER, GROUP_KM_HEADER, GROUP_MIN_PAGE_SIZE, GROUP_PAGE_SIZE, GROUP_VALUE_BASIS, KIND_LABELS, countOf, kgOf, rowStatusText } from './group-completion.view';
import { OperationsFacade } from './operations.facade';
import { plural } from '../../shared/ui/plural';

const ROW_HEIGHT = 40;
/** Cabecera de la tabla: 34 px y su línea inferior. */
const HEAD_HEIGHT = 35;
/** Aire bajo el módulo hasta el borde de la ventana (relleno de la página). */
const BOTTOM_RESERVE = 24;
const MEASURE_DEBOUNCE_MS = 150;
const KINDS: readonly CompletionGroupKind[] = ['municipality', 'vehicle'];

/**
 * «Completar por grupos»: atajo de la pestaña «Por completar». Una tabla paginada de tamaño fijo (8 filas, menos si la ventana es baja: nunca hay scroll) con los municipios
 * cuyos viajes no traen distancia, donde la empresa declara los km por viaje, y otra con los vehículos a los que les falta un dato. Presentacional: el estado vive en `GroupCompletionFacade`.
 */
@Component({
  selector: 'app-group-completion',
  imports: [NgTemplateOutlet, RouterLink, VehicleEfficiencyDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .gc { display: grid; gap: 8px; padding: 10px 12px 8px; }
      .tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 4px; padding: 3px; border-radius: 12px; background: var(--c-s3); }
      .tab { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 34px; padding: 0 12px; border-radius: 9px; font-size: 0.88rem; font-weight: 650; white-space: nowrap; color: var(--c-text2); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
      .tab:hover { background: color-mix(in srgb, var(--c-sf) 80%, transparent); }
      .tab[aria-selected='true'] { background: var(--c-sf); color: var(--c-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--c-head) 14%, transparent), inset 0 -2px 0 var(--c-primary); }
      .tab:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .tab .n { min-width: 28px; padding: 1px 8px; border-radius: 999px; background: color-mix(in srgb, var(--c-head) 14%, var(--c-sf)); font-size: 0.74rem; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; color: var(--c-text2); }
      .helper { margin: 0; font-size: 0.8rem; line-height: 1.3; color: var(--c-text2); }
      .tbl { min-width: 0; }
      table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.84rem; }
      th, td { padding: 0 8px; text-align: left; }
      thead th { height: 34px; border-bottom: 1px solid var(--c-bd); background: var(--c-s2); font-size: 0.74rem; font-weight: 700; white-space: nowrap; color: var(--c-mute2); }
      td { height: 40px; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); vertical-align: middle; color: var(--c-head); }
      .num { font-variant-numeric: tabular-nums; text-align: right; }
      th.num { text-align: right; }
      th.c-trips { width: 120px; } th.c-plates { width: 84px; } th.c-km { width: 230px; } th.c-st { width: 30%; }
      th.c-reason { width: 26%; } th.c-act { width: 40%; }
      td.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
      td.st { overflow: hidden; font-size: 0.78rem; color: var(--c-text2); }
      td.st .bad { color: var(--c-danger); font-weight: 600; }
      td.st .good { color: var(--c-success); font-weight: 600; }
      td.reason { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.78rem; color: var(--c-text2); }
      .km { display: flex; align-items: center; gap: 6px; }
      .km .input { width: 100%; min-width: 0; box-sizing: border-box; min-height: 32px; padding-block: 2px; text-align: right; font-variant-numeric: tabular-nums; }
      .km .u { flex: none; font-size: 0.76rem; color: var(--c-mu); }
      .ctl { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .ctl .input { flex: 1 1 140px; min-width: 0; box-sizing: border-box; min-height: 32px; padding-block: 2px; }
      .ctl .btn, .strip .btn { min-height: 32px; padding: 0 12px; font-size: 0.8rem; white-space: nowrap; }
      .ctl small { font-size: 0.76rem; color: var(--c-text2); }
      .ctl small.bad { color: var(--c-danger); font-weight: 600; }
      .ctl small.good { color: var(--c-success); font-weight: 600; }
      .ctl a { font-size: 0.8rem; font-weight: 650; color: var(--c-accent); }
      .ctl a:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .skel i { display: block; height: 12px; border-radius: 6px; background: linear-gradient(90deg, var(--c-s3) 25%, var(--c-s2) 50%, var(--c-s3) 75%); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
      @keyframes shimmer { to { background-position: -200% 0; } }
      .empty { display: grid; place-items: center; gap: 4px; min-height: 120px; text-align: center; }
      .empty h2 { margin: 0; font-size: 1rem; color: var(--c-head); }
      .empty p { margin: 0; font-size: 0.84rem; color: var(--c-text2); }
      .alert { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0; padding: 8px 10px; font-size: 0.82rem; }
      .strip { position: sticky; bottom: 0; display: grid; gap: 4px; padding: 8px 10px; border-radius: 10px; background: var(--c-s3); }
      .strip .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; }
      .stats { display: flex; flex-wrap: wrap; flex: 1 1 320px; gap: 4px 18px; margin: 0; font-size: 0.78rem; color: var(--c-text2); }
      .stats div { display: inline-flex; gap: 6px; align-items: baseline; }
      .stats dt, .stats dd { margin: 0; }
      .stats dd { font-weight: 700; font-size: 0.9rem; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .acts { display: flex; flex: none; gap: 8px; }
      .msg { margin: 0; min-height: 20px; font-size: 0.8rem; color: var(--c-text2); }
      .msg.ok { color: var(--c-success); font-weight: 600; }
      .msg.bad { color: var(--c-danger); font-weight: 600; }
      .pager { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 0.8rem; color: var(--c-mu); }
      .pager b { color: var(--c-head); font-variant-numeric: tabular-nums; }
      .pager .nav { display: inline-flex; gap: 6px; margin-left: auto; }
      .pager .btn { min-height: 32px; padding: 0 12px; font-size: 0.8rem; }
      .spin { width: 14px; height: 14px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (max-width: 899px) { th.c-plates, td.plates, th.c-reason, td.reason { display: none; } th.c-km { width: 190px; } th.c-st { width: 38%; } }
      @media (prefers-reduced-motion: reduce) { .skel i, .spin { animation: none; } .tab { transition: none; } }
    `,
  ],
  template: `
    <section class="gc" aria-label="Completar por grupos" data-testid="group-completion" [attr.aria-busy]="facade.groups.status() === 'loading' || facade.busy()">
      <div class="tabs" role="tablist" aria-label="Qué completar por grupos" data-testid="group-tabs">
        @for (k of kinds; track k) {
          <button type="button" class="tab" role="tab" [id]="'gc-tab-' + k" aria-controls="gc-panel" [attr.data-testid]="'group-tab-' + k" [attr.aria-selected]="facade.kind() === k" [attr.tabindex]="facade.kind() === k ? 0 : -1" (click)="facade.setKind(k)" (keydown)="onTabKey($event)">
            {{ kindLabels[k] }}@if (facade.totals(); as totals) { <span class="n" [attr.data-testid]="'group-count-' + k">{{ count(totals[k].groups) }}</span> }
          </button>
        }
      </div>

      <div id="gc-panel" role="tabpanel" [attr.aria-labelledby]="'gc-tab-' + facade.kind()" class="tbl">
        @if (facade.kind() === 'municipality') { <p class="helper" data-testid="group-helper">{{ helper }}</p> }
        @else if (!facade.canManageVehicles()) { <p class="helper" data-testid="group-vehicle-hint">Solo quien administra vehículos puede guardar el combustible o la configuración; el rendimiento se declara en su propio formulario.</p> }
        @else { <p class="helper">Cada cambio se guarda en el vehículo y vuelve a evaluar sus viajes pendientes.</p> }

        @if (facade.groups.status() === 'error') {
          <div class="alert alert-danger" role="alert" data-testid="group-error"><div>{{ facade.groups.error()?.message ?? 'No se pudieron cargar los grupos.' }}</div><button type="button" class="btn btn-secondary btn-sm" data-testid="group-retry" (click)="facade.load()">Reintentar</button></div>
        } @else {
          <div [style.min-height.px]="tableHeight()" data-testid="group-table-wrap">
            @if (facade.kind() === 'municipality') {
              <table data-testid="group-table">
                <caption class="sr-only">Municipios con viajes sin distancia</caption>
                <thead><tr>
                  <th scope="col">Municipio</th><th scope="col" class="num c-trips">Viajes pendientes</th><th scope="col" class="num c-plates">Placas</th>
                  <th scope="col" class="c-km">{{ kmHeader }}</th><th scope="col" class="c-st">Estado</th>
                </tr></thead>
                <tbody>
                  @if (!facade.data()) {
                    @for (n of skeletonRows(); track n) { <tr class="skel" aria-hidden="true" data-testid="group-skeleton"><td><i style="width: 70%"></i></td><td><i style="width: 50%"></i></td><td class="plates"><i style="width: 40%"></i></td><td><i style="width: 80%"></i></td><td><i style="width: 60%"></i></td></tr> }
                  } @else {
                    @for (g of facade.data()!.items; track g.key; let i = $index) {
                      @let code = g.municipalityCode ?? g.key;
                      <tr data-testid="group-row">
                        <td class="name" [attr.title]="g.label">{{ g.label }}</td>
                        <td class="num">{{ count(g.trips) }}</td>
                        <td class="num plates">{{ count(g.plates) }}</td>
                        <td>
                          <div class="km">
                            <input class="input" type="text" inputmode="decimal" autocomplete="off" data-gc-input [attr.data-testid]="'group-km-' + code" [attr.aria-label]="'Km por viaje en ' + g.label + ' (' + basis + ')'" [attr.aria-invalid]="rowMessage(code) && !rowOk(code) ? 'true' : null" [attr.aria-describedby]="'gc-st-' + code" [disabled]="!facade.canComplete() || facade.busy()" [value]="facade.draftOf(code)" (input)="facade.setDraft(code, read($event))" (keydown.enter)="nextInput($event)" />
                            <span class="u" aria-hidden="true">km</span>
                          </div>
                        </td>
                        <td class="st" [id]="'gc-st-' + code" data-testid="group-status">
                          @if (rowMessage(code); as m) { <span [class.bad]="!rowOk(code)" [class.good]="rowOk(code)">{{ m }}</span> } @else { <span aria-hidden="true">—</span> }
                        </td>
                      </tr>
                    }
                  }
                </tbody>
              </table>
            } @else {
              <table data-testid="group-table">
                <caption class="sr-only">Vehículos con viajes por completar</caption>
                <thead><tr>
                  <th scope="col">Vehículo</th><th scope="col" class="c-reason">Motivo</th><th scope="col" class="num c-trips">Viajes pendientes</th><th scope="col" class="c-act">Acción sugerida</th>
                </tr></thead>
                <tbody>
                  @if (!facade.data()) {
                    @for (n of skeletonRows(); track n) { <tr class="skel" aria-hidden="true" data-testid="group-skeleton"><td><i style="width: 70%"></i></td><td class="reason"><i style="width: 80%"></i></td><td><i style="width: 50%"></i></td><td><i style="width: 70%"></i></td></tr> }
                  } @else {
                    @for (g of facade.data()!.items; track g.key) {
                      <tr data-testid="group-row">
                        <td class="name" [attr.title]="g.label">{{ g.label }}</td>
                        <td class="reason" [attr.title]="g.reasonLabel">{{ g.reasonLabel ?? '—' }}</td>
                        <td class="num">{{ count(g.trips) }}</td>
                        <td><div class="ctl" [attr.data-testid]="'group-action-' + g.key">@switch (g.suggestedAction) {
                          @case ('SET_VEHICLE_FUEL') {
                            @if (g.form.vehicleId) {
                              <select class="input" [attr.aria-label]="'Combustible de ' + g.label" data-testid="group-fuel" [disabled]="!facade.canManageVehicles() || busyRow(g)" (change)="facade.setVehicleDraft(g.key, { fuel: read($event) })">
                                <option value="" [selected]="!facade.vehicleDraft(g.key).fuel">Elegir combustible</option>
                                @for (f of fuels; track f.value) { <option [value]="f.value" [selected]="f.value === facade.vehicleDraft(g.key).fuel">{{ f.label }}</option> }
                              </select>
                              <button type="button" class="btn btn-primary" data-testid="group-save" [disabled]="!facade.canManageVehicles() || busyRow(g) || !facade.vehicleDraft(g.key).fuel" (click)="facade.saveVehicle(g)">@if (busyRow(g)) { <span class="spin" aria-hidden="true"></span> }Guardar</button>
                            } @else { <ng-container [ngTemplateOutlet]="register" /> }
                          }
                          @case ('SET_VEHICLE_CONFIGURATION') {
                            @if (g.form.vehicleId) {
                              <select class="input" [attr.aria-label]="'Configuración de ' + g.label" data-testid="group-configuration" [disabled]="!facade.canManageVehicles() || busyRow(g)" (change)="facade.setVehicleDraft(g.key, { configuration: read($event) })">
                                <option value="" [selected]="!facade.vehicleDraft(g.key).configuration">Elegir configuración</option>
                                @for (c of configurations(); track c.value) { <option [value]="c.value" [selected]="c.value === facade.vehicleDraft(g.key).configuration">{{ c.label }}</option> }
                              </select>
                              <button type="button" class="btn btn-primary" data-testid="group-save" [disabled]="!facade.canManageVehicles() || busyRow(g) || !facade.vehicleDraft(g.key).configuration" (click)="facade.saveVehicle(g)">@if (busyRow(g)) { <span class="spin" aria-hidden="true"></span> }Guardar</button>
                            } @else { <ng-container [ngTemplateOutlet]="register" /> }
                          }
                          @case ('DECLARE_VEHICLE_EFFICIENCY') {
                            @if (g.form.vehicleId) { <button type="button" class="btn btn-secondary" data-testid="group-efficiency" (click)="facade.openEfficiency(g)">Declarar rendimiento</button> } @else { <ng-container [ngTemplateOutlet]="register" /> }
                          }
                          @default { <small>{{ g.suggestedAction ? actionLabels[g.suggestedAction] : '—' }}</small> }
                        }
                          @if (facade.vehicleErrors()[g.key]; as e) { <small class="bad" role="alert" data-testid="group-vehicle-error">{{ e }}</small> }
                          @if (facade.vehicleOutcomes()[g.key]; as o) {
                            <small class="good" data-testid="group-vehicle-outcome">{{ o.message }}</small>
                            @if (o.canEstimate && g.form.vehicleId) { <button type="button" class="btn btn-secondary" data-testid="group-estimate" (click)="facade.openEfficiency(g)">Puede estimarse</button> }
                          }
                        </div></td>
                      </tr>
                    }
                  }
                </tbody>
              </table>
            }
            @if (facade.data() && facade.data()!.items.length === 0) {
              <div class="empty" data-testid="group-empty"><h2>{{ emptyText[facade.kind() ?? 'municipality'] }}</h2><p>Cuando haya viajes que se puedan completar por grupo, aparecerán aquí.</p></div>
            }
          </div>
        }
      </div>

      <div class="strip" role="group" aria-label="Resumen de lo que se va a aplicar" data-testid="group-strip">
        @if (facade.kind() === 'municipality') {
          <div class="row">
            <dl class="stats">
              <div><dt>Municipios con km</dt><dd data-testid="group-filled">{{ count(facade.filled().length) }}</dd></div>
              <div><dt>Viajes afectados</dt><dd data-testid="group-affected">{{ facade.preview() ? count(facade.preview()!.totals.affected) : '—' }}</dd></div>
              <div><dt>kg CO₂ estimados</dt><dd data-testid="group-kg">{{ facade.preview() ? kg(facade.preview()!.totals.expectedKgCo2) : '—' }}</dd></div>
            </dl>
            <div class="acts">
              <button type="button" class="btn btn-secondary" data-testid="group-clear" [disabled]="facade.busy() || facade.drafts().size === 0" (click)="facade.clearDrafts()">Limpiar</button>
              @if (facade.preview(); as p) {
                <button type="button" class="btn btn-primary" data-testid="group-apply" [disabled]="!facade.canApply()" [attr.aria-busy]="facade.busy()" (click)="facade.apply()">@if (facade.busy()) { <span class="spin" aria-hidden="true"></span>Aplicando… } @else { Aplicar a {{ count(p.totals.affected) }} {{ p.totals.affected === 1 ? 'viaje' : 'viajes' }} }</button>
              } @else {
                <button type="button" class="btn btn-primary" data-testid="group-preview" [disabled]="!facade.canPreview()" [attr.aria-busy]="facade.busy()" [attr.aria-describedby]="facade.canComplete() ? null : 'gc-perm'" (click)="facade.requestPreview()">@if (facade.busy()) { <span class="spin" aria-hidden="true"></span>Revisando… } @else { Vista previa }</button>
              }
            </div>
          </div>
        }
        <p class="msg" [class.ok]="!!facade.result() && !facade.error()" [class.bad]="!!facade.error() || facade.stale()" data-testid="group-message">{{ message() }}</p>
        @if (!facade.canComplete()) { <small class="sr-only" id="gc-perm">Necesitas el permiso para cargar datos de la empresa para completar por grupos</small> }
      </div>

      @if (facade.data(); as page) {
        <nav class="pager" aria-label="Páginas de grupos" data-testid="group-pager">
          <span role="status" aria-live="polite">Página <b>{{ page.page }}</b> de <b>{{ count(page.totalPages || 1) }}</b>@if (facade.totals(); as t) { · <b data-testid="group-total">{{ count(t[page.kind].groups) }}</b> {{ page.kind === 'municipality' ? 'municipios' : 'vehículos' }} }</span>
          <span class="nav">
            <button type="button" class="btn btn-secondary" data-testid="group-prev" [disabled]="page.page <= 1 || facade.groups.status() === 'loading'" (click)="facade.setPage(page.page - 1)">Anterior</button>
            <button type="button" class="btn btn-secondary" data-testid="group-next" [disabled]="page.page >= page.totalPages || facade.groups.status() === 'loading'" (click)="facade.setPage(page.page + 1)">Siguiente</button>
          </span>
        </nav>
      }
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="group-live">{{ facade.announcement() }}</span>
    </section>

    <ng-template #register><a routerLink="/vehiculos" data-testid="group-register-vehicle">Registrar el vehículo en Mis vehículos</a></ng-template>

    @if (facade.efficiencyVehicle(); as vehicle) { <app-vehicle-efficiency-dialog [vehicle]="vehicle" (closed)="facade.closeEfficiency()" /> }
    @if (facade.efficiencyError(); as e) { <p class="alert alert-danger" role="alert" data-testid="group-efficiency-error">{{ e.message }}</p> }
  `,
})
export class GroupCompletionComponent {
  protected readonly facade = inject(GroupCompletionFacade);
  private readonly operations = inject(OperationsFacade);
  private readonly vehicles = inject(VehiclesFacade);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly kinds = KINDS;
  protected readonly kindLabels = KIND_LABELS;
  protected readonly emptyText = EMPTY_TEXT;
  protected readonly actionLabels = ACTION_LABELS;
  protected readonly helper = GROUP_HELPER;
  protected readonly basis = GROUP_VALUE_BASIS;
  protected readonly kmHeader = GROUP_KM_HEADER;
  protected readonly fuels = FUEL_OPTIONS;
  protected readonly count = countOf;
  protected readonly kg = kgOf;
  protected readonly skeletonRows = computed(() => Array.from({ length: this.facade.pageSize() }, (_, i) => i + 1));
  /** Alto fijo de la tabla (cabecera y filas): cambiar de página no mueve el resumen ni el paginador. */
  protected readonly tableHeight = computed(() => HEAD_HEIGHT + this.facade.pageSize() * ROW_HEIGHT);
  protected readonly configurations = computed(() => (this.vehicles.catalog.data()?.items ?? []).map((item) => ({ value: item.code, label: `${item.code} · ${item.shortName}` })));

  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Lo que se dice en la franja: el error, la vista previa vencida, el resultado de aplicar o los viajes que no se completan por grupo. */
  protected readonly message = computed(() => {
    const error = this.facade.error();

    if (error) return error.message;

    if (this.facade.stale()) return 'La revisión ya no corresponde a los datos actuales. Pide la vista previa de nuevo.';

    const result = this.facade.result();

    if (result) {
      const done = `Aplicados ${countOf(result.applied)} · ahora calculados ${countOf(result.nowCalculated)} · siguen pendientes ${countOf(result.stillPending)} · retenidos ${countOf(result.held)}`;

      return result.alreadyCompleted > 0 ? `${done} · ya completados ${countOf(result.alreadyCompleted)}` : done;
    }

    if (this.facade.hasProblems()) return 'Corrija los km marcados para pedir la vista previa.';

    const loose = Object.values(this.facade.data()?.ungrouped ?? {}).reduce((sum, n) => sum + n, 0);

    return loose > 0 ? `${plural(loose, 'viaje pendiente más', 'viajes pendientes más')} no se completa${loose === 1 ? '' : 'n'} por grupo.` : '';
  });

  constructor() {
    // La lista de configuraciones sale del catálogo que ya usa «Mis vehículos».
    effect(() => {
      if (this.facade.kind() === 'vehicle' && this.vehicles.catalog.status() === 'idle') untracked(() => this.vehicles.loadCatalog());
    });

    // Otra carga elegida en el filtro cambia el alcance: se piden de nuevo los grupos y se descarta la vista previa.
    let scope = this.operations.importFileId();

    effect(() => {
      const next = this.operations.importFileId();

      untracked(() => {
        if (next === scope) return;

        scope = next;
        this.facade.discardScope();
      });
    });

    // Sin scroll: el número de filas se ajusta al alto de la ventana (8 como máximo).
    const resize = (): void => this.measureSoon();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);

    observer?.observe(this.host.nativeElement);
    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      clearTimeout(this.timer);
    });
    effect(() => {
      this.facade.kind();
      void this.facade.data();
      untracked(() => this.measureSoon());
    });
  }

  protected read(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  /** Lo que se dice de una fila: el error del servidor, el de validación o lo que la vista previa previó. */
  protected rowMessage(code: string): string | null {
    const server = this.facade.serverErrors()[code];

    if (server) return server;

    const problem = this.facade.problems()[code];

    if (problem) return problem;

    const row = this.facade.rowPreview(code);

    return row ? rowStatusText(row) : null;
  }

  protected rowOk(code: string): boolean {
    return !this.facade.serverErrors()[code] && !this.facade.problems()[code] && !!this.facade.rowPreview(code);
  }

  protected busyRow(group: CompletionGroup): boolean {
    return this.facade.vehicleBusy() === group.key;
  }

  /** Enter baja por la columna de km (en la última fila, al botón principal); Tab sigue el orden normal. */
  protected nextInput(event: Event): void {
    event.preventDefault();

    const inputs = Array.from(this.host.nativeElement.querySelectorAll<HTMLInputElement>('input[data-gc-input]'));
    const index = inputs.indexOf(event.target as HTMLInputElement);
    const next = inputs[index + 1] ?? this.host.nativeElement.querySelector<HTMLElement>('[data-testid="group-preview"]:not(:disabled), [data-testid="group-apply"]:not(:disabled)');

    next?.focus();
  }

  protected onTabKey(event: KeyboardEvent): void {
    const index = KINDS.indexOf(this.facade.kind() ?? 'municipality');
    const next = { ArrowRight: (index + 1) % KINDS.length, ArrowLeft: (index + KINDS.length - 1) % KINDS.length, Home: 0, End: KINDS.length - 1 }[event.key];

    if (next === undefined) return;

    event.preventDefault();
    this.facade.setKind(KINDS[next]);
    this.host.nativeElement.querySelector<HTMLElement>(`#gc-tab-${KINDS[next]}`)?.focus();
  }

  private measureSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.measure(), MEASURE_DEBOUNCE_MS);
  }

  /** Filas que caben entre el módulo y el borde de la ventana: lo fijo (pestañas, ayuda, cabecera, resumen y pie) se lee del DOM. */
  private measure(): void {
    const root: HTMLElement = this.host.nativeElement;
    const wrap = root.querySelector<HTMLElement>('[data-testid="group-table-wrap"]');

    if (!wrap || !this.facade.open()) return;

    const top = root.getBoundingClientRect().top + window.scrollY;
    const chrome = root.getBoundingClientRect().height - wrap.getBoundingClientRect().height + HEAD_HEIGHT;
    const rows = Math.floor((window.innerHeight - top - chrome - BOTTOM_RESERVE) / ROW_HEIGHT);

    this.facade.setPageSize(Math.max(GROUP_MIN_PAGE_SIZE, Math.min(GROUP_PAGE_SIZE, rows)));
  }
}
