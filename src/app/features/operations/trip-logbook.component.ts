import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FrequentRoute } from '../../domain/models/frequent-routes';
import { ManualVehicle, ReplaceOutcome } from '../../domain/models/manual-trips';
import { ComboOption, ComboboxComponent } from '../../shared/ui/combobox.component';
import { FUEL_OPTIONS } from '../vehicles/vehicles.labels';
import { FrequentRouteChipsComponent } from './frequent-routes-chips.component';
import { FrequentRoutesFacade } from './frequent-routes.facade';
import { UUID } from './operations.facade';
import { routeKmLabel } from './frequent-routes.view';
import { RoutesManagerComponent } from './routes-manager.component';
import { TripBatchComponent } from './trip-batch.component';
import { TripVoidDialogComponent } from './trip-void-dialog.component';
import { TripVoidFacade } from './trip-void.facade';
import { SessionTrip, TripLogbookFacade } from './trip-logbook.facade';
import { RecentTripsComponent } from './recent-trips.component';
import { TripLogbookPanelComponent } from './trip-logbook-panel.component';
import { TripLogbookSessionComponent } from './trip-logbook-session.component';
import { ASK_ADMIN_TEXT, VehicleQuickCreateFacade } from './vehicle-quick-create.facade';
import { correctionHeadline } from './registration.view';
import { FIELD_IDS, co2Display, lastTripLabel } from './trip-logbook.view';

const SWAP_ICON = 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7';
/** Cuántos caracteres de la placa hacen falta para decir «no hay ese vehículo». */
const UNKNOWN_PLATE_MIN = 3;

/**
 * `/operaciones/registrar` — «Registrar viaje»: formulario breve con teclado primero y, a la derecha, «Así va a quedar» (vista previa del servidor). Debajo, lo registrado en esta sesión.
 * Contenedor: el estado vive en `TripLogbookFacade`; el panel y la lista son presentacionales. Cabe en la pantalla sin scroll (`fit` en la ruta).
 */
@Component({
  selector: 'app-trip-logbook',
  imports: [ComboboxComponent, FrequentRouteChipsComponent, RoutesManagerComponent, TripBatchComponent, TripLogbookPanelComponent, RecentTripsComponent, TripLogbookSessionComponent, TripVoidDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-height: 0; container-type: inline-size; }
      .page { display: grid; gap: 8px; }
      header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 16px; }
      h1 { margin: 0; font-size: 1.35rem; letter-spacing: -0.03em; color: var(--c-head); }
      .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; }
      .modes { display: inline-flex; margin: 0; padding: 2px; gap: 2px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-s2); }
      .mode { min-height: 28px; padding: 0 14px; border: 0; border-radius: 8px; background: none; font: inherit; font-size: 0.82rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .mode[aria-selected='true'] { background: var(--c-sf); color: var(--c-head); box-shadow: 0 1px 2px rgb(0 0 0 / 12%); }
      .mode:focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; }
      .fix { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; padding: 6px 10px; border: 1px solid var(--c-primary); border-radius: 12px; background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); font-size: 0.84rem; color: var(--c-head); }
      .fix b { font-weight: 750; }
      .fix .grow { flex: 1 1 auto; min-width: 0; }
      .chiprow { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .chiprow app-frequent-route-chips { flex: 1 1 auto; min-width: 0; }
      .routehint { margin: 0; font-size: 0.74rem; color: var(--c-text2); }
      .keys { margin: 0; font-size: 0.74rem; color: var(--c-mu); }
      @media (max-height: 760px) { .keys { display: none; } }
      kbd { padding: 0 5px; border: 1px solid var(--c-bd); border-radius: 5px; background: var(--c-s2); font: inherit; font-size: 0.72rem; font-weight: 650; color: var(--c-text2); }
      .cols { display: grid; gap: 8px; align-items: start; }
      .cols { grid-template-areas: 'form' 'panel' 'session'; grid-template-columns: minmax(0, 1fr); }
      .form { grid-area: form; }
      .side { grid-area: panel; display: grid; gap: 8px; align-content: start; min-width: 0; }
      app-trip-logbook-session { grid-area: session; }
      @container (min-width: 860px) { .cols { grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); grid-template-areas: 'form panel' 'session panel'; grid-template-rows: auto 1fr; } }
      form, .quick { position: relative; display: grid; gap: 7px; padding: 10px 14px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .row1 { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
      .row3 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
      .path { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: end; gap: 6px; }
      .f { display: grid; gap: 2px; min-width: 0; align-content: start; }
      .f label, .f .lbl { font-size: 0.76rem; font-weight: 650; color: var(--c-head); }
      .f .input { width: 100%; box-sizing: border-box; min-height: 36px; padding-block: 4px; }
      .f .input[aria-invalid='true'] { border-color: var(--c-danger); }
      .f small { font-size: 0.72rem; color: var(--c-mu); }
      .f .bad { color: var(--c-danger); }
      .meta { display: flex; flex-wrap: wrap; gap: 2px 8px; font-size: 0.74rem; color: var(--c-text2); }
      .meta .tag { padding: 0 6px; border-radius: 999px; background: var(--c-warning-bg); color: var(--c-warning); font-weight: 700; }
      .chip { flex: 0 1 auto; justify-self: start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 28px; padding: 0 12px; border: 1px solid var(--c-primary); border-radius: 999px; background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); font: inherit; font-size: 0.8rem; font-weight: 650; color: var(--c-head); cursor: pointer; }
      .chip:hover { background: color-mix(in srgb, var(--c-primary) 20%, var(--c-sf)); }
      .swap { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 1px solid var(--c-bd); border-radius: 9px; background: var(--c-sf); color: var(--c-text2); cursor: pointer; }
      .swap svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .link { justify-self: start; padding: 0; border: 0; background: none; font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; }
      .need { padding: 6px 8px; border: 1px solid var(--c-primary); border-radius: 10px; background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); }
      .seg { display: inline-flex; gap: 0; margin: 0; padding: 0; border: 1px solid var(--c-bd); border-radius: 8px; overflow: hidden; }
      .seg label { display: inline-flex; align-items: center; min-height: 28px; padding: 0 10px; font-size: 0.76rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .seg label.on { background: var(--c-primary); color: var(--c-on-primary, var(--c-sf)); }
      .seg input { position: absolute; opacity: 0; pointer-events: none; }
      .seg label:focus-within { outline: 2px solid var(--c-primary); outline-offset: -2px; }
      .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .bar .btn { min-height: 38px; padding: 0 16px; }
      .bar .grow { flex: 1 1 auto; min-width: 0; }
      .draft { display: inline-flex; align-items: center; gap: 8px; font-size: 0.76rem; color: var(--c-mu); }
      .saved { display: block; margin: 0; padding: 5px 9px; border-radius: 8px; background: var(--c-success-bg); color: var(--c-success); font-size: 0.82rem; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .notice { margin: 0; padding: 5px 9px; border-radius: 8px; background: var(--c-info-bg); color: var(--c-info); font-size: 0.8rem; }
      .alert { margin: 0; padding: 6px 9px; font-size: 0.82rem; }
      .unknown { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; margin: 0; font-size: 0.78rem; color: var(--c-text2); }
      .quick h2 { margin: 0; font-size: 1rem; color: var(--c-head); }
      .quick h2:focus { outline: none; }
      .spin { display: inline-block; width: 14px; height: 14px; margin-right: 6px; vertical-align: -2px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
      @media (max-height: 760px) { .page, form, .quick { gap: 6px; } form, .quick { padding-block: 8px 10px; } .f .input { min-height: 34px; } }
      @media (max-height: 700px) { .page { gap: 4px; } .mode { min-height: 24px; } .modes { padding: 1px; } .f .input, .swap { min-height: 30px; height: auto; } .swap { width: 30px; } .chip { min-height: 26px; } }
      @media (max-width: 719px) { .row, .row1, .row3 { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <div class="page">
      <h1 class="sr-only" id="lb-title" tabindex="-1">{{ facade.correction() ? 'Corregir viaje' : 'Registrar viaje' }}</h1>
      <div class="top">
      @if (!correcting()) {
        <div class="modes" role="tablist" aria-label="Modo de registro" data-testid="logbook-modes">
          <button type="button" class="mode" role="tab" id="lb-tab-single" aria-controls="lb-single" [attr.aria-selected]="mode() === 'single'" [attr.tabindex]="mode() === 'single' ? 0 : -1" data-testid="mode-single" (click)="setMode('single')" (keydown)="onModeKey($event)">Un viaje</button>
          <button type="button" class="mode" role="tab" id="lb-tab-batch" aria-controls="lb-single" [attr.aria-selected]="mode() === 'batch'" [attr.tabindex]="mode() === 'batch' ? 0 : -1" data-testid="mode-batch" (click)="setMode('batch')" (keydown)="onModeKey($event)">Varios</button>
        </div>
      }
      @if (mode() === 'single' || correcting()) { <p class="keys" data-testid="logbook-keys"><kbd>Enter</kbd> guarda@if (!correcting()) { · <kbd>Alt</kbd>+<kbd>Enter</kbd> guarda y registra otro }</p> }
      </div>

      @if (mode() === 'batch' && !correcting()) {
        <div id="lb-single" role="tabpanel" aria-labelledby="lb-tab-batch"><app-trip-batch /></div>
      } @else {
      <div class="cols" id="lb-single" role="tabpanel" [attr.aria-labelledby]="'lb-tab-' + mode()">
        @if (facade.correctionStatus() === 'loading') { <p class="notice" role="status" data-testid="fix-loading">Cargando el viaje…</p> }
        @if (facade.templateStatus() === 'loading') { <p class="notice" role="status" data-testid="tpl-loading">Cargando el viaje original…</p> }
        @if (facade.templateStatus() === 'error' && facade.templateError(); as e) { <p class="alert alert-danger" role="alert" data-testid="tpl-error">{{ e.message }}</p> }
        @if (facade.correctionStatus() === 'error' && facade.correctionError(); as e) {
          <p class="alert alert-danger" role="alert" data-testid="fix-error">{{ e.message }} <button type="button" class="link" data-testid="fix-back" (click)="facade.cancelCorrection()">Volver a registrar viajes</button></p>
        }
        @if (quick.isOpen()) {
          <section class="quick form" aria-labelledby="lb-quick-title" data-testid="quick-create" tabindex="-1" (keydown.escape)="closeQuick()">
            <h2 id="lb-quick-title" tabindex="-1" #quickTitle>Registrar vehículo nuevo</h2>
            <div class="row">
              <div class="f">
                <label for="qc-plate">Placa</label>
                <input id="qc-plate" class="input" type="text" autocomplete="off" maxlength="40" [value]="quick.plate()" [attr.aria-invalid]="quick.fieldErrors()['plate'] ? 'true' : null" [attr.aria-describedby]="quick.fieldErrors()['plate'] ? 'qc-plate-err' : null" data-testid="qc-plate" (input)="quick.plate.set(read($event))" />
                @if (quick.fieldErrors()['plate']; as e) { <small class="bad" id="qc-plate-err" data-testid="qc-error-plate">{{ e }}</small> }
              </div>
              <div class="f">
                <label for="qc-config">Configuración</label>
                <select id="qc-config" class="input" [attr.aria-invalid]="quick.fieldErrors()['configuration'] ? 'true' : null" [attr.aria-describedby]="quick.fieldErrors()['configuration'] ? 'qc-config-err' : null" data-testid="qc-config" (change)="quick.configurationCode.set(read($event))">
                  <option value="" [selected]="!quick.configurationCode()">{{ quick.catalogStatus() === 'loading' ? 'Cargando…' : 'Elegir' }}</option>
                  @for (c of quick.configurations(); track c.value) { <option [value]="c.value" [selected]="c.value === quick.configurationCode()">{{ c.label }}</option> }
                </select>
                @if (quick.fieldErrors()['configuration']; as e) { <small class="bad" id="qc-config-err" data-testid="qc-error-configuration">{{ e }}</small> }
              </div>
              <div class="f">
                <label for="qc-fuel">Combustible</label>
                <select id="qc-fuel" class="input" [attr.aria-invalid]="quick.fieldErrors()['fuel'] ? 'true' : null" [attr.aria-describedby]="quick.fieldErrors()['fuel'] ? 'qc-fuel-err' : null" data-testid="qc-fuel" (change)="quick.fuelType.set(read($event))">
                  <option value="" [selected]="!quick.fuelType()">Elegir</option>
                  @for (o of fuelOptions; track o.value) { <option [value]="o.value" [selected]="o.value === quick.fuelType()">{{ o.label }}</option> }
                </select>
                @if (quick.fieldErrors()['fuel']; as e) { <small class="bad" id="qc-fuel-err" data-testid="qc-error-fuel">{{ e }}</small> }
              </div>
              <div class="f">
                <label for="qc-capacity">Capacidad (t), opcional</label>
                <input id="qc-capacity" class="input" type="text" inputmode="decimal" autocomplete="off" [value]="quick.capacity()" data-testid="qc-capacity" (input)="quick.capacity.set(read($event))" />
              </div>
            </div>
            @if (quick.error(); as e) { <p class="alert alert-danger" role="alert" data-testid="qc-error">{{ e.message }}</p> }
            <div class="bar">
              <button type="button" class="btn btn-primary" data-testid="qc-save" [disabled]="quick.saving()" [attr.aria-busy]="quick.saving()" (click)="saveQuick()">@if (quick.saving()) { <span class="spin" aria-hidden="true"></span>Registrando… } @else { Registrar vehículo }</button>
              <button type="button" class="btn btn-ghost" data-testid="qc-cancel" [disabled]="quick.saving()" (click)="closeQuick()">Volver al viaje</button>
            </div>
          </section>
        } @else if ((facade.correctionStatus() === 'idle' || facade.correctionStatus() === 'ready') && facade.templateStatus() !== 'loading') {
          <form class="form" novalidate aria-label="Datos del viaje" data-testid="logbook-form" [attr.aria-busy]="facade.saving()" (submit)="onSubmit($event)" (keydown.alt.enter)="onAlternate($event)">
            @if (facade.correction(); as fix) {
              <p class="fix" role="note" data-testid="fix-banner">
                <span class="grow">Corrigiendo <b>{{ fix.tripRef ?? 'el viaje' }}</b>: al guardar reemplaza ese viaje y queda en el historial como corregido.</span>
                <button type="button" class="link" data-testid="fix-cancel" [disabled]="facade.saving()" (click)="facade.cancelCorrection()">Cancelar corrección</button>
              </p>
            }
            @if (facade.banner(); as banner) { <p class="notice" role="note" data-testid="lb-banner">{{ banner }}</p> }
            <div class="row1">
              <div class="f">
                <label for="lb-vehicle">Vehículo</label>
                <app-combobox #vehicleBox [inputId]="ids.vehicle" testId="lb-vehicle" placeholder="Placa" emptyText="No hay vehículos con esa placa" [required]="true" [disabled]="facade.saving()" [text]="facade.vehicleText()" [options]="vehicleOptions()" [loading]="facade.vehicles.loading()" [invalid]="!!err('vehicle')" [describedBy]="err('vehicle') ? 'lb-vehicle-err' : null" (typed)="facade.typeVehicle($event)" (opened)="facade.openVehicles()" (picked)="facade.pickVehicle($event)" />
                @if (facade.vehicle(); as v) {
                  <span class="meta" data-testid="lb-vehicle-info">@if (v.configuration) { <span>{{ v.configuration }}</span> }@if (v.fuelLabel) { <span>{{ v.fuelLabel }}</span> }@if (v.capacityTons !== null) { <span>{{ v.capacityTons }} t</span> }@if (!v.active) { <span class="tag">Inactivo</span> }</span>
                }
                @if (err('vehicle'); as e) { <small class="bad" id="lb-vehicle-err" data-testid="lb-error-vehicle">{{ e }}</small> }
                @if (unknownPlate()) {
                  <p class="unknown" data-testid="lb-unknown-plate">
                    <span>No hay un vehículo con esa placa.</span>
                    @if (quick.canCreate()) { <button type="button" class="link" data-testid="lb-new-vehicle" (click)="openQuick()">Registrar vehículo nuevo</button> }
                    @else { <span data-testid="lb-ask-admin">{{ askAdmin }}</span> }
                  </p>
                }
              </div>
              <div class="f">
                <label for="lb-date">Fecha</label>
                <input id="lb-date" class="input" type="date" required [attr.min]="facade.options.data()?.minDate" [attr.max]="facade.options.data()?.maxDate" [value]="facade.date()" [disabled]="facade.saving()" [attr.aria-invalid]="err('date') ? 'true' : null" [attr.aria-describedby]="err('date') ? 'lb-date-err' : null" data-testid="lb-date" (input)="facade.setDate(read($event))" />
                @if (err('date'); as e) { <small class="bad" id="lb-date-err" data-testid="lb-error-date">{{ e }}</small> }
              </div>
              <div class="f">
                <label for="lb-cargo">Carga (t), opcional</label>
                <input id="lb-cargo" class="input" type="text" inputmode="decimal" autocomplete="off" [value]="facade.cargo()" [disabled]="facade.saving()" [attr.aria-invalid]="err('cargo') ? 'true' : null" [attr.aria-describedby]="err('cargo') ? 'lb-cargo-err' : null" data-testid="lb-cargo" (input)="facade.setCargo(read($event))" />
                @if (err('cargo'); as e) { <small class="bad" id="lb-cargo-err" data-testid="lb-error-cargo">{{ e }}</small> }
              </div>
            </div>
            <div class="chiprow">
              @if (facade.repeatable(); as last) {
                <button type="button" class="chip" data-testid="lb-repeat" [attr.title]="'Repetir último viaje (' + lastLabel(last) + ')'" (click)="repeatLast()">Repetir último viaje ({{ lastLabel(last) }})</button>
              }
              @if (routes.canManage() && !facade.correction()) {
                <app-frequent-route-chips [routes]="routes.chips.data()?.items ?? []" [selectedId]="facade.route()?.id ?? null" (picked)="pickRoute($event)" (manage)="openRoutes()" />
              }
            </div>

            <div class="path">
              <div class="f">
                <label for="lb-origin">Origen</label>
                <app-combobox [inputId]="ids.origin" testId="lb-origin" placeholder="Municipio" emptyText="No hay municipios con ese nombre" [required]="true" [disabled]="facade.saving()" [text]="facade.originText()" [options]="placeOptions('origin')" [loading]="facade.placesLoading()" [invalid]="!!err('origin')" [describedBy]="err('origin') ? 'lb-origin-err' : null" (typed)="facade.typePlace('origin', $event)" (opened)="facade.openPlaces('origin')" (picked)="facade.pickPlace('origin', $event)" />
                @if (err('origin'); as e) { <small class="bad" id="lb-origin-err" data-testid="lb-error-origin">{{ e }}</small> }
              </div>
              <button type="button" class="swap" aria-label="Intercambiar origen y destino" title="Intercambiar origen y destino" data-testid="lb-swap" [disabled]="facade.saving()" (click)="facade.swap()"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="swapIcon" /></svg></button>
              <div class="f">
                <label for="lb-destination">Destino</label>
                <app-combobox [inputId]="ids.destination" testId="lb-destination" placeholder="Municipio" emptyText="No hay municipios con ese nombre" [required]="true" [disabled]="facade.saving()" [text]="facade.destinationText()" [options]="placeOptions('destination')" [loading]="facade.placesLoading()" [invalid]="!!err('destination')" [describedBy]="err('destination') ? 'lb-destination-err' : null" (typed)="facade.typePlace('destination', $event)" (opened)="facade.openPlaces('destination')" (picked)="facade.pickPlace('destination', $event)" />
                @if (err('destination'); as e) { <small class="bad" id="lb-destination-err" data-testid="lb-error-destination">{{ e }}</small> }
              </div>
            </div>

            @if (facade.route(); as route) {
              <p class="routehint" data-testid="lb-route-hint">Ruta «{{ route.name }}»@if (kmLabel(route); as km) { · {{ km }} (se usan si no escribe otros km) } @else { · sin km declarados }</p>
            }

            @if (facade.needsFuel()) {
              <div class="f">
                <label for="lb-fuel">Combustible del viaje</label>
                <select id="lb-fuel" class="input" [disabled]="facade.saving()" [attr.aria-invalid]="err('fuel') ? 'true' : null" [attr.aria-describedby]="err('fuel') ? 'lb-fuel-err' : null" data-testid="lb-fuel" (change)="facade.setFuel(read($event))">
                  <option value="" [selected]="!facade.fuelChoice()">Elegir</option>
                  @for (f of facade.options.data()?.fuels ?? []; track f.value) { <option [value]="f.value" [selected]="f.value === facade.fuelChoice()">{{ f.label }}</option> }
                </select>
                @if (err('fuel'); as e) { <small class="bad" id="lb-fuel-err" data-testid="lb-error-fuel">{{ e }}</small> } @else { <small>El vehículo no tiene combustible registrado.</small> }
              </div>
            }

            <div class="row3">
              <div class="f">
                <label for="lb-value">Consumo real, opcional</label>
                <input id="lb-value" class="input" type="text" inputmode="decimal" autocomplete="off" [value]="facade.consumption()" [disabled]="facade.saving() || !facade.fuel()" [attr.aria-invalid]="err('value') ? 'true' : null" [attr.aria-describedby]="err('value') ? 'lb-value-err' : null" data-testid="lb-value" (input)="facade.setConsumption(read($event))" />
                @if (err('value'); as e) { <small class="bad" id="lb-value-err" data-testid="lb-error-value">{{ e }}</small> }
              </div>
              <div class="f">
                <label for="lb-unit">Unidad</label>
                <select id="lb-unit" class="input" [disabled]="facade.saving() || !facade.fuel()" [attr.aria-invalid]="err('unit') ? 'true' : null" [attr.aria-describedby]="err('unit') ? 'lb-unit-err' : null" data-testid="lb-unit" (change)="facade.setConsumptionUnit(read($event))">
                  <option value="" [selected]="!facade.consumptionUnit()">Elegir</option>
                  @for (u of facade.consumptionUnits(); track u.value) { <option [value]="u.value" [selected]="u.value === facade.consumptionUnit()">{{ u.label }}</option> }
                </select>
                @if (err('unit'); as e) { <small class="bad" id="lb-unit-err" data-testid="lb-error-unit">{{ e }}</small> }
              </div>
              @if (facade.distanceVisible()) {
                <div class="f" [class.need]="facade.distanceRequired()" data-testid="lb-distance-block">
                  <label for="lb-distance">Km recorridos{{ facade.distanceRequired() ? ' (necesarios)' : '' }}</label>
                  <input id="lb-distance" class="input" type="text" inputmode="decimal" autocomplete="off" [value]="facade.distance()" [disabled]="facade.saving()" [attr.aria-invalid]="err('distance') ? 'true' : null" [attr.aria-describedby]="err('distance') ? 'lb-distance-err' : null" data-testid="lb-distance" (input)="facade.setDistance(read($event))" />
                  @if (facade.distance().trim()) {
              <fieldset class="seg" data-testid="lb-distance-source" aria-label="Origen de la distancia">
                <label [class.on]="facade.distanceSource() === 'USER'"><input type="radio" name="lb-source" value="USER" [checked]="facade.distanceSource() === 'USER'" (change)="facade.setDistanceSource('USER')" />Declarada</label>
                <label [class.on]="facade.distanceSource() === 'ODOMETER'"><input type="radio" name="lb-source" value="ODOMETER" [checked]="facade.distanceSource() === 'ODOMETER'" (change)="facade.setDistanceSource('ODOMETER')" />Odómetro</label>
              </fieldset>
                  }
                  @if (err('distance'); as e) { <small class="bad" id="lb-distance-err" data-testid="lb-error-distance">{{ e }}</small> }
                </div>
              } @else {
                <div class="f"><span class="lbl" aria-hidden="true">&nbsp;</span><button type="button" class="link" data-testid="lb-distance-open" (click)="openDistance()">Declarar km recorridos</button></div>
              }
            </div>
            @if (facade.moreVisible()) {
              <div class="row" data-testid="lb-more">
                <div class="f">
                  <label for="lb-efficiency">Rendimiento declarado, opcional</label>
                  <input id="lb-efficiency" class="input" type="text" inputmode="decimal" autocomplete="off" aria-describedby="lb-efficiency-help" [value]="facade.efficiency()" [disabled]="facade.saving() || !facade.fuel()" [attr.aria-invalid]="err('efficiency') ? 'true' : null" data-testid="lb-efficiency" (input)="facade.setEfficiency(read($event))" />
                  @if (err('efficiency'); as e) { <small class="bad" data-testid="lb-error-efficiency">{{ e }}</small> } @else { <small id="lb-efficiency-help">Solo si lo conoce; si no, la plataforma usará el valor de referencia del tipo de vehículo.</small> }
                </div>
                <div class="f">
                  <label for="lb-efficiency-unit">Unidad</label>
                  <select id="lb-efficiency-unit" class="input" [disabled]="facade.saving() || !facade.fuel()" [attr.aria-invalid]="err('efficiencyUnit') ? 'true' : null" data-testid="lb-efficiency-unit" (change)="facade.setEfficiencyUnit(read($event))">
                    <option value="" [selected]="!facade.efficiencyUnit()">Elegir</option>
                    @for (u of facade.efficiencyUnits(); track u.value) { <option [value]="u.value" [selected]="u.value === facade.efficiencyUnit()">{{ u.label }}</option> }
                  </select>
                  @if (err('efficiencyUnit'); as e) { <small class="bad" data-testid="lb-error-efficiency-unit">{{ e }}</small> }
                </div>
              </div>
            }
            @if (facade.notice(); as n) { <p class="notice" role="note" data-testid="lb-notice">{{ n }}</p> }
            @if (facade.saveError(); as e) { <p class="alert alert-danger" role="alert" data-testid="lb-error">{{ e.message }}</p> }

            <div class="bar">
              @if (facade.correctionStale()) {
                <button type="button" class="btn btn-primary" data-testid="fix-reload" [disabled]="facade.saving()" (click)="facade.reloadCorrection()">Cargar de nuevo el viaje</button>
              } @else {
                <button type="submit" class="btn btn-primary" data-testid="lb-save" [disabled]="facade.saving() || !facade.canRegister()" [attr.aria-busy]="facade.saving()">@if (facade.saving()) { <span class="spin" aria-hidden="true"></span>Guardando… } @else { {{ facade.correction() ? 'Guardar corrección' : 'Guardar viaje' }} }</button>
              }
              @if (!facade.correction()) {
                <button type="button" class="btn btn-secondary" data-testid="lb-save-another" [disabled]="facade.saving() || !facade.canRegister()" (click)="facade.save(true)">Guardar y registrar otro</button>
                @if (!facade.moreVisible()) { <button type="button" class="link" data-testid="lb-more-open" (click)="facade.openMore()">Más datos</button> }
              }
              <span class="grow">
                @if (facade.lastSaved(); as l) { <span class="saved" role="status" data-testid="lb-last-saved">Guardado {{ l.trip.tripId ?? '' }} · {{ savedText(l.result.status, l.result.kgCo2) }}</span> }
                @if (facade.lastCorrection(); as c) { <span class="saved" role="status" data-testid="lb-last-fix">{{ fixText(c) }}</span> }
              </span>
              @if (facade.draftSaved() && !facade.correction()) {
                <span class="draft" data-testid="lb-draft">Borrador guardado <button type="button" class="link" data-testid="lb-draft-discard" (click)="facade.discardDraft()">Descartar borrador</button></span>
              }
            </div>
          </form>
        }

        <div class="side">
          <app-trip-logbook-panel [preview]="facade.preview()" [status]="facade.previewStatus()" [error]="facade.previewError()" [waitingFor]="facade.waitingFor()" [stopped]="facade.pendingRepeat()" [distinctConfirmed]="facade.distinctConfirmed()" [saving]="facade.saving()" (focusField)="focusField($event)" (review)="view($event)" (distinct)="facade.confirmDistinct()" />
          <app-recent-trips [refresh]="facade.sessionTrips().length" />
        </div>
        <app-trip-logbook-session [trips]="facade.sessionTrips()" (voidRequested)="requestVoid($event)" (editRequested)="requestEdit($event)" />
      </div>
      }
    </div>
    @if (voidFacade.isOpen()) { <app-trip-void-dialog (closed)="closeVoid()" /> }
    @if (routes.isOpen()) { <app-routes-manager (closed)="closeRoutes()" /> }
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="logbook-live">{{ facade.announcement() || voidFacade.announcement() }}</span>
  `,
})
export class TripLogbookComponent {
  protected readonly facade = inject(TripLogbookFacade);
  protected readonly quick = inject(VehicleQuickCreateFacade);
  protected readonly voidFacade = inject(TripVoidFacade);
  protected readonly routes = inject(FrequentRoutesFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly vehicleBox = viewChild<ComboboxComponent>('vehicleBox');
  private readonly quickTitle = viewChild<ElementRef<HTMLElement>>('quickTitle');
  private voidOpener: Element | null = null;
  private routesOpener: Element | null = null;

  protected readonly mode = signal<'single' | 'batch'>('single');
  protected readonly correcting = computed(() => this.facade.correctionStatus() !== 'idle');
  protected readonly kmLabel = routeKmLabel;

  protected readonly ids = FIELD_IDS;
  protected readonly swapIcon = SWAP_ICON;
  protected readonly fuelOptions = FUEL_OPTIONS;
  protected readonly askAdmin = ASK_ADMIN_TEXT;
  protected readonly lastLabel = lastTripLabel;
  protected readonly vehicleOptions = computed<readonly ComboOption[]>(() =>
    this.facade.vehicles.results().map((v) => ({
      key: v.plate,
      label: v.plate,
      detail: [v.configuration, v.fuelLabel, v.capacityTons !== null ? `${v.capacityTons} t` : null].filter((x): x is string => !!x).join(' · ') || null,
      tag: v.active ? null : 'Inactivo',
    })),
  );
  /** La placa escrita no es de ningún vehículo de la empresa. */
  protected readonly unknownPlate = computed(
    () => this.facade.vehicleText().trim().length >= UNKNOWN_PLATE_MIN && !this.facade.vehicle() && !this.facade.vehicles.loading() && !this.facade.vehicles.failed() && this.facade.vehicles.results().length === 0,
  );

  constructor() {
    this.facade.enter();
    this.routes.loadChips();

    // «Editar» desde Viajes llega con `?edit=<id>`: abre el formulario en modo «Corregir viaje» y limpia la dirección.
    const edit = this.route.snapshot.queryParamMap.get('edit');

    if (edit) {
      this.facade.startCorrection(edit);
      void this.router.navigate([], { queryParams: { edit: null }, queryParamsHandling: 'merge', replaceUrl: true });
    } else {
      this.openTemplateFromLink();
    }

    // El foco vuelve al primer campo cuando el formulario queda listo para otro viaje (después de guardar o descartar).
    effect(() => {
      if (this.facade.focusFirst() > 0) untracked(() => setTimeout(() => this.vehicleBox()?.focus()));
    });

    // Un viaje anulado desde la lista se marca como tal.
    effect(() => {
      const voided = this.voidFacade.voided();

      if (voided) untracked(() => this.facade.markVoided(voided));
    });

    // El alta rápida lleva el foco a su título al abrirse.
    effect(() => {
      if (this.quick.isOpen()) untracked(() => setTimeout(() => this.quickTitle()?.nativeElement.focus()));
    });
  }

  /** «Duplicar» y «Viaje de regreso» llegan con `?from=<id del viaje>&mode=duplicate|return`: el formulario se llena con lo que el servidor armó de ese viaje y se limpia la dirección. */
  private openTemplateFromLink(): void {
    const params = this.route.snapshot.queryParamMap;
    const [from, mode] = [params.get('from'), params.get('mode')];

    if (from === null && mode === null) return;

    if (from && UUID.test(from) && (mode === 'duplicate' || mode === 'return')) this.facade.startFrom(from, mode);

    void this.router.navigate([], { queryParams: { from: null, mode: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected read(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected err(field: string): string | undefined {
    return this.facade.fieldErrors()[field];
  }

  protected placeOptions(kind: 'origin' | 'destination'): readonly ComboOption[] {
    if (this.facade.placeField() !== kind) return [];

    const recents = this.facade.recentCodes();

    return this.facade.placeOptions().map((p) => ({ key: p.code, label: p.label, detail: recents.has(p.code) ? 'Frecuente' : null }));
  }

  protected repeatLast(): void {
    this.facade.repeatLast();
    setTimeout(() => this.focusField(FIELD_IDS.cargo));
  }

  protected savedText(status: string, kg: number | null): string {
    return status === 'CALCULATED' ? `${co2Display(kg)?.kg ?? '—'} kg CO₂` : 'quedó por completar';
  }

  protected openDistance(): void {
    this.facade.openDistance();
    setTimeout(() => this.focusField(FIELD_IDS.distance));
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.facade.save(false);
  }

  protected onAlternate(event: Event): void {
    event.preventDefault();
    this.facade.save(true);
  }

  protected openQuick(): void {
    this.quick.open(this.facade.vehicleText());
  }

  protected closeQuick(): void {
    this.quick.close();
    setTimeout(() => this.vehicleBox()?.focus());
  }

  protected saveQuick(): void {
    this.quick.submit((vehicle: ManualVehicle) => {
      this.facade.selectVehicle(vehicle);
      setTimeout(() => this.focusField(FIELD_IDS.origin));
    });
  }

  /** Lleva el foco al campo que pide el panel (el de km se abre si aún no estaba). */
  protected focusField(id: string): void {
    if (id === FIELD_IDS.distance && !this.facade.distanceVisible()) this.facade.openDistance();

    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus());
  }

  protected view(tripId: string): void {
    void this.router.navigate(['/operaciones'], { queryParams: { trip: tripId } });
  }

  protected setMode(mode: 'single' | 'batch'): void {
    this.mode.set(mode);
  }

  /** Flechas izquierda/derecha cambian de modo (patrón de pestañas) y llevan el foco a la pestaña elegida. */
  protected onModeKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

    event.preventDefault();
    const next = this.mode() === 'single' ? 'batch' : 'single';

    this.mode.set(next);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="mode-${next}"]`)?.focus());
  }

  protected pickRoute(route: FrequentRoute): void {
    this.facade.applyRoute(route);
    setTimeout(() => this.focusField(FIELD_IDS.cargo));
  }

  protected openRoutes(): void {
    this.routesOpener = document.activeElement;
    this.routes.open(window.innerHeight);
  }

  protected closeRoutes(): void {
    this.routes.close();
    const opener = this.routesOpener as HTMLElement | null;

    this.routesOpener = null;
    setTimeout(() => (opener?.isConnected ? opener : this.vehicleBox())?.focus?.());
  }

  protected fixText(outcome: ReplaceOutcome): string {
    return `${correctionHeadline(outcome)}${outcome.trip.supersedes?.tripId ? ` · Reemplaza a ${outcome.trip.supersedes.tripId}` : ''}${outcome.trip.tripId ? ` (${outcome.trip.tripId})` : ''}`;
  }

  /** «Editar» desde la lista de la sesión: el viaje vuelve al formulario para corregirlo. */
  protected requestEdit(trip: SessionTrip): void {
    this.mode.set('single');
    this.facade.startCorrection(trip.id);
  }

  protected requestVoid(trip: SessionTrip): void {
    this.voidOpener = document.activeElement;
    this.voidFacade.request(trip.detail);
  }

  protected closeVoid(): void {
    this.voidFacade.cancel();
    const opener = this.voidOpener as HTMLElement | null;

    this.voidOpener = null;
    setTimeout(() => (opener?.isConnected ? opener : this.vehicleBox())?.focus?.());
  }
}
