import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, convertToParamMap } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { OrganizationContext } from '../../core/org/organization-context';
import { GRANULARITIES, GRANULARITY_TEXT, parseGranularity } from '../../domain/models/granularity';
import { DedupFilter, OperationTrip, OperationsView } from '../../domain/models/operations';
import { CursorPagerComponent } from '../../shared/ui/cursor-pager.component';
import { PageHeroComponent } from '../../shared/ui/page-hero.component';
import { PeriodSelectorComponent } from '../dashboard/period-selector.component';
import { FUEL_OPTIONS } from '../vehicles/vehicles.labels';
import { OPERATIONS_PAGE_SIZES, OperationsFacade, SEARCH_MAX_LENGTH, StatusFilter, UUID, VIEWS } from './operations.facade';
import { DEDUP_OPTIONS, STATUS_OPTIONS, VIEW_LABELS, countText, detailErrorText, listErrorText } from './operations.view';
import { measureFitPageSize } from './operations.fit';
import { ICONS } from './operations.icons';
import { OPERATIONS_STYLES } from './operations.styles';
import { OperationsTableComponent } from './operations-table.component';
import { BulkCompletionComponent } from './bulk-completion.component';
import { BulkCompletionFacade } from './bulk-completion.facade';
import { GroupCompletionComponent } from './group-completion.component';
import { GroupCompletionFacade } from './group-completion.facade';
import { PendingTemplateFacade } from './pending-template.facade';
import { OperationExportsComponent } from './operation-exports.component';
import { TripCompletionComponent } from './trip-completion.component';
import { TripCompletionFacade } from './trip-completion.facade';
import { TripDetailPanelComponent } from './trip-detail-panel.component';
import { TripVoidDialogComponent } from './trip-void-dialog.component';
import { TripVoidFacade } from './trip-void.facade';

const FIT_DEBOUNCE_MS = 150;

/** Errores del servidor que se dicen dentro del popover de «Exportar» (la persona los corrige ahí mismo). */
const PANEL_ERROR_CODES: readonly string[] = ['INVALID_GRANULARITY', 'GRANULARITY_TOO_FINE', 'INVALID_PERIOD'];

/**
 * «Viajes» (antes «Operaciones logísticas»): los viajes de la empresa con navegación por cursor (Anterior/Siguiente, total acotado «10.000+»), pestañas con conteos,
 * filtros que viven en la URL, búsqueda con espera de 300 ms y un panel de detalle que se pide solo al abrir un viaje. Muestra lo que el servidor
 * guardó: ningún cálculo ambiental pasa por aquí. Exportar descarga un Excel profesional con los mismos filtros y pestaña (lo genera el servidor).
 */
@Component({
  selector: 'app-operations',
  imports: [RouterLink, BulkCompletionComponent, GroupCompletionComponent, OperationExportsComponent, TripCompletionComponent, OperationsTableComponent, TripVoidDialogComponent, PageHeroComponent, PeriodSelectorComponent, CursorPagerComponent, TripDetailPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick($event)' },
  styles: [OPERATIONS_STYLES],
  template: `
    <div class="page">
      <div class="top">
        <app-page-hero [dense]="true" [art]="false" title="Viajes" subtitle="Consulta los viajes registrados, su información operacional y las emisiones de CO₂." />
        @if (canSeeImports()) {
          <div class="bar"><app-period-selector data-testid="period" [periods]="facade.periods.data() ?? []" [selection]="facade.period()" [status]="facade.periods.status()" [link]="null" (selected)="facade.setPeriod($event)" (retry)="facade.load()" /></div>
        }
      </div>

      <section class="card filters" aria-label="Filtros de los viajes">
        <div class="vtabs" role="tablist" aria-label="Estado de los viajes" data-testid="view-tabs">
          @for (v of views; track v) {
            <button type="button" class="vtab" role="tab" id="ops-tab-{{ v }}" aria-controls="ops-results" [attr.data-testid]="'view-' + v" [attr.aria-selected]="facade.view() === v" [attr.tabindex]="facade.view() === v ? 0 : -1" (click)="facade.setView(v)" (keydown)="onViewKey($event)">
              {{ labels[v] }}
              @if (facade.summary.data(); as counts) { <span class="n" [attr.data-testid]="'count-' + v">{{ countOf(counts[v]) }}</span> } @else { <span class="n pending" aria-hidden="true"></span> }
            </button>
          }
        </div>

        <form class="row" role="search" (submit)="$event.preventDefault()">
          <div class="search">
            <label class="cap" for="ops-search">Buscar</label>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path [attr.d]="icons.search" /></svg>
            <input id="ops-search" class="input" type="search" aria-label="Buscar viajes" placeholder="ID, placa, origen o destino" autocomplete="off" data-testid="search" [attr.maxlength]="maxSearch" [value]="facade.searchText()" (input)="onSearch($event)" />
            @if (facade.searchText()) { <button type="button" class="x" aria-label="Borrar la búsqueda" data-testid="clear-search" (click)="facade.clearSearch()"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.clear" /></svg></button> }
          </div>
          <label class="field"><span class="cap">Combustible</span>
            <select class="input" data-testid="fuel" (change)="facade.setFuel(value($event) || null)">
              <option value="" [selected]="!facade.fuel()">Todos</option>
              @for (f of fuels; track f.value) { <option [value]="f.value" [selected]="f.value === facade.fuel()">{{ f.label }}</option> }
            </select>
          </label>
          <label class="field"><span class="cap">Estado</span>
            <select class="input" data-testid="status" (change)="onStatus($event)">
              <option value="" [selected]="!facade.status()">Todos</option>
              @for (s of statuses; track s.value) { <option [value]="s.value" [selected]="s.value === facade.status()">{{ s.label }}</option> }
            </select>
          </label>
          @if (canSeeImports()) {
            <label class="field"><span class="cap">Archivo de carga</span>
              <select class="input" data-testid="import-file" (change)="facade.setImportFile(value($event) || null)">
                <option value="" [selected]="!facade.importFileId()">Todos</option>
                @for (f of importFileOptions(); track f.id) { <option [value]="f.id" [selected]="f.id === facade.importFileId()">{{ f.fileName }}</option> }
              </select>
            </label>
          }
          <div class="actions">
          <button type="button" class="btn btn-secondary ico-btn" title="Más filtros" data-testid="more-filters" aria-controls="ops-more" [attr.aria-expanded]="moreOpen()" (click)="toggleMore()"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.filter" /></svg><span class="sr-only">Más filtros</span>@if (facade.dedup() !== 'counted') { <span class="dot" data-testid="more-active" aria-hidden="true"></span><span class="sr-only">: hay un filtro de duplicados activo</span> }</button>
          <span class="export"><button type="button" class="btn btn-secondary ico-btn" title="Exportar" aria-controls="ops-export" [attr.aria-expanded]="facade.exportPanelOpen()" [disabled]="!facade.canExport() || facade.exporting()" [attr.aria-busy]="facade.exporting()" [attr.aria-describedby]="facade.canExport() ? null : 'ops-export-hint'" data-testid="export" (click)="toggleExport()">@if (facade.exporting()) { <span class="spin" aria-hidden="true"></span><span class="sr-only">Preparando…</span> } @else { <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.download" /></svg><span class="sr-only">Exportar</span> }</button>@if (!facade.canExport()) { <small class="sr-only" id="ops-export-hint" data-testid="export-hint">No hay viajes para exportar con los filtros actuales</small> }</span>
          <app-operation-exports />
          <span class="export"><button type="button" class="btn btn-primary register" [disabled]="!canRegister()" [attr.aria-describedby]="canRegister() ? null : 'ops-register-hint'" data-testid="register-trip" (click)="openRegistration()"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.plus" /></svg>Registrar viaje</button>@if (!canRegister()) { <small class="sr-only" id="ops-register-hint" data-testid="register-hint">Necesitas el permiso para cargar datos de la empresa para registrar viajes</small> }</span>
          </div>
        </form>

        @if (facade.view() === 'pending' && template.canDownload()) {
          <div class="fix" role="group" aria-label="Descargar los viajes pendientes para corregirlos" data-testid="pending-template">
            <button type="button" class="btn btn-secondary" data-testid="pending-template-download" [disabled]="template.downloading() || template.empty()" [attr.aria-busy]="template.downloading()" aria-describedby="ops-fix-help" (click)="template.download()">
              @if (template.downloading()) { <span class="spin" aria-hidden="true"></span>Preparando… } @else { <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.download" /></svg>Descargar para corregir }
            </button>
            <span class="txt">
              @if (template.pendingCount(); as pending) { <strong data-testid="pending-template-count">{{ countOf(pending) }} {{ pending.value === 1 && !pending.capped ? 'viaje pendiente' : 'viajes pendientes' }}</strong> }
              <span class="hint" id="ops-fix-help" data-testid="pending-template-help">@if (template.empty()) { No hay viajes pendientes para descargar con la carga y el periodo elegidos. } @else { Excel con el formato de la plantilla de carga: completa lo que falta y vuelve a subirlo en Cargar información. }</span>
            </span>
            @if (groups.canComplete()) {
              <button type="button" class="btn btn-secondary" data-testid="group-toggle" aria-controls="ops-groups" [attr.aria-pressed]="groups.open()" (click)="toggleGroups()">{{ groups.open() ? 'Volver a la lista' : 'Completar por grupos' }}</button>
            }
            <span class="sr-only" role="status" aria-live="polite">@if (template.done()) { Descarga lista }</span>
            @if (template.done()) {
              <p class="ok" data-testid="pending-template-done">Descarga lista. Completa lo que falta en Excel y @if (template.canUpload()) { <a routerLink="/cargas" data-testid="pending-template-upload">súbelo en Cargar información</a> } @else { pide que lo suban en Cargar información }.</p>
            }
            @if (template.error(); as failure) { <div class="alert alert-danger" role="alert" data-testid="pending-template-error"><div>{{ failure.message }}</div></div> }
          </div>
        }

        @if (moreOpen()) {
          <div class="more" id="ops-more" role="group" aria-label="Más filtros" data-testid="more-panel" tabindex="-1" (keydown.escape)="closeMore($event)">
            <label class="field"><span class="cap">Duplicados</span>
              <select class="input" data-testid="dedup" (change)="facade.setDedup(dedupValue($event))">
                @for (d of dedups; track d.value) { <option [value]="d.value" [selected]="d.value === facade.dedup()">{{ d.label }}</option> }
              </select>
            </label>
            <p class="hint">Los duplicados y los retenidos se muestran con su estado y nunca suman en los totales ni en las emisiones.</p>
          </div>
        }
        @if (facade.exportPanelOpen()) {
          <div class="more" id="ops-export" role="group" aria-label="Exportar a Excel" data-testid="export-panel" tabindex="-1" (keydown.escape)="closeExport($event)">
            <label class="field"><span class="cap">Granularidad de la evolución</span>
              <select class="input" data-testid="export-granularity" aria-describedby="ops-export-help" (change)="onGranularity($event)">
                @for (g of granularities; track g) { <option [value]="g" [selected]="g === facade.evolutionGranularity()" [disabled]="facade.isGranularityRefused(g)">{{ granularityText[g].option }}</option> }
              </select>
            </label>
            <p class="hint" id="ops-export-help">La hoja «Evolución de emisiones» suma solo viajes calculados y contados una vez, con el periodo y los filtros de combustible, carga y búsqueda actuales.</p>
            @if (panelFailure(); as failure) { <div class="alert alert-danger" role="alert" data-testid="export-panel-error"><div>{{ failure.message }}</div></div> }
            <button type="button" class="btn btn-primary" data-testid="export-excel" [disabled]="!facade.canExport() || facade.exporting() || facade.granularityRefused()" [attr.aria-busy]="facade.exporting()" (click)="facade.exportReport()">@if (facade.exporting()) { <span class="spin" aria-hidden="true"></span>Preparando… } @else { Descargar Excel }</button>
          </div>
        }
        @if (facade.exportOffer(); as offer) {
          <div class="alert" role="alert" data-testid="export-offer"><div>{{ offer.maxRows ? 'El reporte tiene más de ' + countOf({ value: offer.maxRows, capped: false }) + ' viajes. ¿Generarlo en segundo plano?' : 'El reporte tiene demasiados viajes para descargarlo directamente. ¿Generarlo en segundo plano?' }}</div><button type="button" class="btn btn-primary btn-sm" data-testid="export-generate" (click)="facade.generateReport()">Generar reporte</button></div>
        }
        @if (facade.exportError(); as failure) {
          @if (failure !== panelFailure()) { <div class="alert alert-danger" role="alert" data-testid="export-error"><div>{{ failure.message }}</div></div> }
        }
        @if (searchHint()) { <p class="hint" role="status" data-testid="search-hint">Escribe al menos 2 caracteres para buscar.</p> }
      </section>

      <div class="layout" [class.with-panel]="!!facade.selectedId()">
        @if (groups.open()) {
          <app-group-completion class="card" id="ops-groups" data-testid="group-module" />
        } @else {
        <section class="card" id="ops-results" role="tabpanel" [attr.aria-labelledby]="'ops-tab-' + facade.view()" aria-label="Viajes" [attr.aria-busy]="facade.refreshing() || facade.list.status() === 'loading'" data-testid="results">
          @if (facade.list.status() === 'error') {
            <div class="alert alert-danger" role="alert" data-testid="list-error"><div>{{ listError() }}</div><button type="button" class="btn btn-secondary btn-sm" data-testid="retry" (click)="facade.retry()">Reintentar</button></div>
          } @else {
            <app-operations-table [items]="facade.items()" [loaded]="!!facade.list.data()" [busy]="facade.refreshing() && !!facade.list.data()" [selectedId]="facade.selectedId()" [pageSize]="facade.pageSize()" [filtered]="facade.hasFilters() || facade.view() !== 'all'" (opened)="open($event.trip, $event.event)" (filtersCleared)="facade.clearFilters()" />
            @if (facade.items().length > 0) {
              <app-cursor-pager [from]="facade.from()" [to]="facade.to()" [totalLabel]="totalLabel()" [pageSize]="facade.pageSize()" [sizes]="sizes" autoLabel="Ajustar a la pantalla" [autoActive]="facade.fitMode()" (autoChosen)="chooseFit()" [hasPrevious]="facade.hasPrevious()" [hasNext]="facade.hasNext()" [busy]="facade.refreshing()" [keepFocus]="true" (previous)="facade.previous()" (next)="facade.next()" (sizeChange)="facade.setPageSize($event)">
                @if (bulk.available() && facade.view() === 'pending') { <app-bulk-completion /> }
              </app-cursor-pager>
            }
          }
        </section>
        }

        @if (facade.selectedId()) {
          <app-trip-detail-panel #panel [trip]="selectedRow()" [detail]="facade.detail.data()" [status]="facade.detail.status()" [errorMessage]="detailError()" [canComplete]="completion.canComplete()" [canRegister]="canRegister()" [editing]="completion.mode() !== 'idle'" [refusal]="refusalText()" (closed)="close()" (retry)="facade.retryDetail()" (completeRequested)="startCompletion()" (duplicateRequested)="startFrom('duplicate')" (returnRequested)="startFrom('return')" (voidRequested)="startVoid()" (editRequested)="startEdit()" (openTrip)="openVersion($event)">
            @if (completion.mode() !== 'idle') {
              <app-trip-completion completion [mode]="completion.mode()" [state]="completion.state.data()" [status]="completion.state.status()" [loadError]="completion.state.error()" [values]="completion.values()" [errors]="completion.fieldErrors()" [saving]="completion.saving()" [error]="completion.error()" [notice]="completion.notice()" [outcome]="completion.outcome()" [hasValues]="completion.hasValues()" [canNext]="!!completion.nextPending()" (changed)="completion.setValue($event.name, $event.value)" (save)="completion.save()" (saveNext)="completion.save(true)" (dismissed)="stopCompletion()" (finished)="finishCompletion()" (next)="nextCompletion()" (continue)="completion.continueEditing()" (retry)="startCompletion()" />
            }
          </app-trip-detail-panel>
        }
      </div>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="completion-live">{{ completion.announcement() }}</span>
      @if (voidFacade.isOpen()) { <app-trip-void-dialog (closed)="voidFacade.cancel()" /> }
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="void-live">{{ voidFacade.announcement() }}</span>
    </div>
  `,
})
export class OperationsComponent {
  protected readonly facade = inject(OperationsFacade);
  protected readonly completion = inject(TripCompletionFacade);
  protected readonly bulk = inject(BulkCompletionFacade);
  protected readonly template = inject(PendingTemplateFacade);
  protected readonly groups = inject(GroupCompletionFacade);
  protected readonly voidFacade = inject(TripVoidFacade);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly panel = viewChild<TripDetailPanelComponent>('panel');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private opener: Element | null = null;
  private voidWasOpen = false;
  private exportWasOpen = false;

  protected readonly icons = ICONS;
  protected readonly views = VIEWS;
  protected readonly labels = VIEW_LABELS;
  protected readonly fuels = FUEL_OPTIONS;
  protected readonly statuses = STATUS_OPTIONS;
  protected readonly dedups = DEDUP_OPTIONS;
  protected readonly sizes = OPERATIONS_PAGE_SIZES;
  protected readonly maxSearch = SEARCH_MAX_LENGTH;
  protected readonly canSeeImports = computed(() => this.access.can('imports:create'));
  /** Registrar viajes se pide con el mismo permiso que subir cargas. */
  protected readonly canRegister = this.canSeeImports;
  protected readonly granularities = GRANULARITIES;
  protected readonly granularityText = GRANULARITY_TEXT;
  private readonly moreToggled = signal(false);
  /** El error de la granularidad o del periodo se dice dentro del popover abierto; cualquier otro, en la alerta de la tarjeta. */
  protected readonly panelFailure = computed(() => {
    const failure = this.facade.exportError();

    return failure && this.facade.exportPanelOpen() && PANEL_ERROR_CODES.includes(failure.code) ? failure : null;
  });
  protected readonly moreOpen = computed(() => this.moreToggled());
  /** Cuando hay un solo carácter escrito: no se busca todavía y se le dice por qué. */
  protected readonly searchHint = computed(() => this.facade.searchText().trim().length === 1);
  protected readonly listError = computed(() => listErrorText(this.facade.list.error()));
  protected readonly refusalText = computed(() => {
    const refusal = this.completion.refusal();

    return refusal && refusal.tripId === this.facade.selectedId() ? refusal.message : null;
  });
  protected readonly detailError = computed(() => (this.facade.detail.error() ? detailErrorText(this.facade.detail.error()) : null));
  /** El total acotado de la primera página se reemplaza por el exacto de la pestaña (mismos filtros) cuando ya llegó. */
  protected readonly totalLabel = computed(() => {
    const tab = this.facade.summary.data()?.[this.facade.view()];

    return countText(tab && !tab.capped ? tab : this.facade.total());
  });
  protected readonly selectedRow = computed<OperationTrip | null>(() => this.facade.items().find((t) => t.id === this.facade.selectedId()) ?? null);
  /** Las cargas ya completadas que se ofrecen; si la URL trae una que no está en la lista, igual se mantiene elegida. */
  protected readonly importFileOptions = computed(() => {
    const files = (this.facade.importFiles.data() ?? []).map((f) => ({ id: f.id, fileName: f.fileName }));
    const chosen = this.facade.importFileId();

    return chosen && !files.some((f) => f.id === chosen) ? [{ id: chosen, fileName: 'Archivo seleccionado' }, ...files] : files;
  });

  protected readonly countOf = countText;

  constructor() {
    // Los filtros de la URL mandan al entrar (recargar o volver conserva la vista); las páginas (cursores) no van en la URL.
    this.facade.restore(this.route.snapshot.queryParamMap);
    this.groups.restore(this.route.snapshot.queryParamMap);
    this.openLinkedTrip(this.route.snapshot.queryParamMap.get('trip'));

    // Un enlace a otra pestaña estando ya en Viajes (p. ej. el aviso «Viajes por completar» de la campana) cambia solo la dirección: la vista la sigue.
    // La propia pantalla también escribe su vista en la dirección; entonces ya coincide y no se hace nada.
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;

      const params = convertToParamMap(this.router.parseUrl(event.urlAfterRedirects).queryParams);

      if (event.urlAfterRedirects.startsWith('/operaciones?') && !event.urlAfterRedirects.startsWith('/operaciones/') && (params.get('view') ?? 'all') !== this.facade.view()) this.facade.restore(params);
    });

    // El estado vive en un facade de raíz: al salir de la pantalla una descarga directa a medias se cancela (si no, el archivo se guardaría en silencio después).
    inject(DestroyRef).onDestroy(() => {
      this.facade.cancelExport();
      this.template.stop();
    });

    // Al abrir el popover de «Exportar» el foco va a su selector; al cerrarlo (Escape, descarga lista, oferta de segundo plano) vuelve a su botón salvo que la persona ya haya movido el foco.
    effect(() => {
      const open = this.facade.exportPanelOpen();
      const wasOpen = this.exportWasOpen;

      untracked(() =>
        setTimeout(() => {
          const root = this.host.nativeElement;

          if (open) return root.querySelector<HTMLElement>('[data-testid="export-granularity"]')?.focus();

          const active = document.activeElement;

          if (wasOpen && (!active || active === document.body)) root.querySelector<HTMLElement>('[data-testid="export"]')?.focus();
        }),
      );
      this.exportWasOpen = open;
    });

    // «Ajustar a la pantalla»: se vuelve a medir al cambiar el tamaño de la ventana o de la página, la pestaña, las filas o el panel (con espera; la petición solo sale si el tamaño cambia).
    const resize = (): void => this.measureSoon();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);

    observer?.observe(this.host.nativeElement);
    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      clearTimeout(this.fitTimer);
    });
    effect(() => {
      this.facade.fitMode();
      this.facade.view();
      this.facade.selectedId();
      void this.facade.items().length;
      untracked(() => this.measureSoon());
    });

    // Carga al entrar y al cambiar de empresa.
    effect(() => {
      this.context.activeOrganizationId();
      untracked(() => this.facade.load());
    });

    // «Completar por grupos» solo existe en «Por completar»: al cambiar de pestaña se vuelve a la lista (lo escrito se conserva).
    effect(() => {
      const view = this.facade.view();

      untracked(() => {
        if (view !== 'pending' && this.groups.open()) this.groups.close();
      });
    });

    // Con `?group=` en la URL el módulo abre y pide su primera página.
    effect(() => {
      this.context.activeOrganizationId();
      untracked(() => {
        if (this.groups.open()) this.groups.load();
      });
    });

    // Un viaje por completar o bloqueado que no se puede completar muestra el motivo del servidor con su guía (solo con permiso).
    effect(() => {
      const detail = this.facade.detail.status() === 'ready' ? this.facade.detail.data() : null;

      untracked(() => this.completion.inspect(detail));
    });

    // La URL sigue al estado de la vista, sin añadir entradas al historial.
    effect(() => {
      const queryParams = { ...this.facade.urlParams(), group: this.facade.view() === 'pending' ? this.groups.kind() : null };

      untracked(() => void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true }));
    });

    // Al cerrarse la confirmación de «Anular viaje» el foco vuelve al panel (al botón si sigue ahí, si no al título).
    effect(() => {
      const open = this.voidFacade.isOpen();

      untracked(() => {
        if (this.voidWasOpen && !open) setTimeout(() => this.panel()?.focusVoid());

        this.voidWasOpen = open;
      });
    });
  }

  /** «Completar por grupos» / «Volver a la lista»: cambia el contenido de «Por completar» sin crecer la página. */
  protected toggleGroups(): void {
    if (this.groups.open()) this.groups.close();
    else this.groups.show('municipality');
  }

  protected chooseFit(): void {
    this.facade.setFitMode();
    this.measureSoon();
  }

  private fitTimer: ReturnType<typeof setTimeout> | undefined;

  private measureSoon(): void {
    if (!this.facade.fitMode()) return;

    clearTimeout(this.fitTimer);
    this.fitTimer = setTimeout(() => this.measureFit(), FIT_DEBOUNCE_MS);
  }

  /** Filas que caben entre la tabla y el borde de la ventana (sin que la página se desplace); si la lista aún no se pintó, no hace nada. */
  private measureFit(): void {
    if (!this.facade.fitMode()) return;

    const pageSize = measureFitPageSize(this.host.nativeElement);

    if (pageSize !== null) this.facade.applyFitSize(pageSize);
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  protected dedupValue(event: Event): DedupFilter {
    return this.value(event) as DedupFilter;
  }

  protected onStatus(event: Event): void {
    this.facade.setStatus((this.value(event) || null) as StatusFilter | null);
  }

  protected onSearch(event: Event): void {
    this.facade.setSearchText((event.target as HTMLInputElement).value);
  }

  protected toggleMore(): void {
    this.facade.exportPanelOpen.set(false);
    this.moreToggled.update((open) => !open);
  }

  protected toggleExport(): void {
    this.moreToggled.set(false);
    this.facade.toggleExportPanel();
  }

  protected onGranularity(event: Event): void {
    this.facade.setEvolutionGranularity(parseGranularity(this.value(event)));
  }

  /** Escape cierra el popover de «Exportar» y el foco vuelve a su botón. */
  protected closeExport(event: Event): void {
    event.stopPropagation();
    this.facade.exportPanelOpen.set(false);
  }

  /** Un clic fuera del botón y del popover de «Exportar» lo cierra. */
  protected onDocumentClick(event: Event): void {
    if (this.facade.exportPanelOpen() && !(event.target as Element).closest('#ops-export, [data-testid="export"]')) this.facade.exportPanelOpen.set(false);
  }

  /** Escape cierra el panel flotante y deja el foco en su botón (el criterio activo se ve en el punto del botón). */
  protected closeMore(event: Event): void {
    event.stopPropagation();
    this.moreToggled.set(false);
    this.host.nativeElement.querySelector<HTMLElement>('[data-testid="more-filters"]')?.focus();
  }

  protected open(trip: OperationTrip, event: Event): void {
    this.opener = event.currentTarget as Element;
    this.completion.cancel();
    this.facade.open(trip.id);
    setTimeout(() => this.panel()?.focusTitle());
  }

  protected startCompletion(): void {
    const id = this.facade.selectedId();

    if (id) this.completion.start(id);
  }

  /** «Cancelar» y «Cerrar»: vuelve al detalle y el foco a «Completar datos». */
  protected stopCompletion(): void {
    this.completion.cancel();
    setTimeout(() => this.panel()?.focusAction());
  }

  protected finishCompletion(): void {
    this.completion.finish();
    setTimeout(() => this.panel()?.focusAction());
  }

  /** Desde el resultado: abre el siguiente viaje por completar de la página (el formulario se abre solo). */
  protected nextCompletion(): void {
    const next = this.completion.nextPending();

    if (!next) return;

    this.facade.detail.reset();
    this.facade.open(next);
    this.completion.start(next, true);
  }

  /** `?trip=<id>` (el enlace «Ver» de «Registrar viaje»): abre el detalle de ese viaje y quita el parámetro de la URL. */
  private openLinkedTrip(tripId: string | null): void {
    if (!tripId || !UUID.test(tripId)) return;

    this.facade.open(tripId);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { trip: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected openRegistration(): void {
    void this.router.navigate(['/operaciones/registrar']);
  }

  /** «Duplicar» y «Viaje de regreso» del detalle: lleva a «Registrar viaje», que se llena con lo que el servidor armó de ese viaje. */
  protected startFrom(mode: 'duplicate' | 'return'): void {
    const id = this.facade.selectedId();

    if (id) void this.router.navigate(['/operaciones/registrar'], { queryParams: { from: id, mode } });
  }

  /** «Editar viaje»: lleva al formulario de «Registrar viaje» en modo «Corregir viaje» con los datos del viaje. */
  protected startEdit(): void {
    const id = this.facade.selectedId();

    if (id) void this.router.navigate(['/operaciones/registrar'], { queryParams: { edit: id } });
  }

  protected startVoid(): void {
    const detail = this.facade.detail.data();

    if (detail) this.voidFacade.request(detail);
  }

  /** Desde un enlace de versión («Reemplaza a…», «Reemplazado por…»): abre el detalle de ese viaje (también si no está en la página actual). */
  protected openVersion(tripId: string): void {
    this.completion.cancel();
    this.facade.detail.reset();
    this.facade.open(tripId);
    setTimeout(() => this.panel()?.focusTitle());
  }

  protected close(): void {
    this.completion.cancel();
    this.facade.close();
    // Si la fila que abrió el detalle ya no está (cambió la página o el filtro), el foco no se pierde: va al buscador.
    const opener = this.opener as HTMLElement | null;
    const target = opener?.isConnected ? opener : this.host.nativeElement.querySelector<HTMLElement>('[data-testid="search"]');

    target?.focus?.();
    this.opener = null;
  }

  /** Flechas, Inicio y Fin cambian de pestaña y llevan el foco a la elegida. */
  protected onViewKey(event: KeyboardEvent): void {
    const order: readonly OperationsView[] = VIEWS;
    const current = order.indexOf(this.facade.view());
    const next = { ArrowRight: (current + 1) % order.length, ArrowLeft: (current + order.length - 1) % order.length, Home: 0, End: order.length - 1 }[event.key];

    if (next === undefined) return;

    event.preventDefault();
    this.facade.setView(order[next]);
    this.host.nativeElement.querySelector<HTMLElement>(`#ops-tab-${order[next]}`)?.focus();
  }
}
