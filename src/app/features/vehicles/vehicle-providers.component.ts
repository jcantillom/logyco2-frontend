import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, output, untracked, viewChild } from '@angular/core';
import { AccessPolicy } from '../../core/auth/access-policy';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { VehicleProvider } from '../../domain/models/vehicle-providers';
import { watchFit } from '../../shared/ui/fit-height';
import { formatCount } from '../../shared/ui/number-format';
import { PaginationComponent } from '../../shared/ui/pagination.component';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { scopeKgText } from '../../shared/ui/scope/scope.view';
import { StatusBadgeComponent } from '../../shared/ui/status-badge.component';
import { PeriodFilterComponent } from '../my-emissions/period-filter.component';
import { PROVIDERS_DEFAULT_ROWS, providerRowsFor } from './vehicle-providers.fit';
import { VehicleProvidersFacade } from './vehicle-providers.facade';
import { PROVIDER_STATUS_LABELS, PROVIDER_STATUS_TEXTS } from './vehicles.labels';

const NONE = '—';

/**
 * Pestaña «Proveedores» de Mis vehículos: los transportistas que la empresa declaró en sus vehículos, con cuántos vehículos tiene cada uno, su estado frente a LoGyCO₂ y los kg de CO₂ y viajes del
 * periodo elegido. Sin scroll interno: las filas por página salen del alto que queda. De una empresa no vinculada solo se muestra el estado; kg o viajes sin dato se pintan «—», nunca 0.
 */
@Component({
  selector: 'app-vehicle-providers',
  imports: [PeriodFilterComponent, PaginationComponent, ResourceStateComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; container-type: inline-size; }
      .panel { border: 1px solid var(--c-bd); border-radius: 16px; background: var(--c-sf); padding: 14px 20px 16px; box-shadow: var(--shadow); }
      .tools { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 12px; }
      .tools p { margin: 0; flex: 1 1 260px; font-size: 0.86rem; color: var(--c-text2); }
      .anchor { height: 0; }
      .tw { border: 1px solid var(--c-bd); border-radius: 14px; overflow: hidden; }
      .tbl { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: 0.87rem; }
      .tbl .c-nit { width: 16%; } .tbl .c-name { width: 26%; } .tbl .c-veh { width: 12%; } .tbl .c-state { width: 20%; } .tbl .c-kg { width: 14%; } .tbl .c-trips { width: 12%; }
      .tbl th { text-align: left; height: 41px; padding: 0 14px; font-weight: 600; font-size: 0.82rem; color: var(--c-text2); background: var(--c-s2); white-space: nowrap; border-bottom: 1px solid var(--c-bd); }
      .tbl td { height: 46px; box-sizing: border-box; padding: 4px 14px; border-bottom: 1px solid var(--c-bd); vertical-align: middle; overflow: hidden; }
      .tbl tbody tr:last-child td { border-bottom: 0; }
      .tbl tbody tr:hover td { background: color-mix(in srgb, var(--c-s2) 60%, transparent); }
      .tbl .n { text-align: right; font-variant-numeric: tabular-nums; }
      .tbl th.n { text-align: right; }
      .tx { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tbl small { display: block; color: var(--c-mu); font-size: 0.76rem; }
      .tbl .na { color: var(--c-mu); }
      .empty { text-align: center; padding: 34px 16px; }
      .empty h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      .empty p { margin: 6px auto 14px; max-width: 520px; color: var(--c-mu); }
      .foot { margin-top: 12px; min-height: 36px; }
      @container (max-width: 720px) {
        .panel { padding: 14px; }
        .tbl { table-layout: auto; }
        .tw { border: 0; border-radius: 0; overflow: visible; }
        .tbl thead { display: none; }
        .tbl, .tbl tbody { display: block; }
        .tbl tr { display: grid; gap: 4px 12px; padding: 12px 14px; margin-bottom: 10px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
        .tbl td { display: block; height: auto; padding: 0; border: 0; overflow: visible; text-align: left; }
        .tbl td[data-l]::before { content: attr(data-l) ': '; color: var(--c-mu); }
        .tbl .n { text-align: left; }
      }
    `,
  ],
  template: `
    <section class="panel" aria-labelledby="providers-heading">
      <h2 id="providers-heading" class="sr-only">Proveedores de tus vehículos</h2>
      <div class="tools">
        <app-emissions-period [preset]="facade.preset()" [customFrom]="facade.customFrom()" [customTo]="facade.customTo()" [invalid]="facade.customInvalid()" (presetChange)="facade.selectPreset($event)" (rangeChange)="facade.setCustomRange($event.from, $event.to)" />
        <p data-testid="providers-note">Los kg de CO₂ y los viajes son los del periodo elegido, de los vehículos de cada proveedor.</p>
      </div>
      <div #rowsAnchor class="anchor" aria-hidden="true"></div>
      <app-resource-state [status]="facade.providers.status()" [error]="facade.providers.error()" (retry)="facade.load()">
        @if (facade.providers.data(); as page) {
          @if (page.total === 0) {
            <div class="empty" data-testid="providers-empty">
              <h2>Aún no tienes proveedores.</h2>
              <p>Declara la propiedad de tus vehículos como contratada, de terceros o subcontratada e indica el NIT del proveedor.</p>
              @if (canManage()) { <button type="button" class="btn btn-secondary" data-testid="providers-register" (click)="register.emit($event)">Registrar vehículo</button> }
            </div>
          } @else {
            <div class="tw">
              <table class="tbl" data-testid="providers-table">
                <caption class="sr-only">Proveedores de los vehículos de la empresa</caption>
                <thead>
                  <tr>
                    <th scope="col" class="c-nit">NIT</th><th scope="col" class="c-name">Proveedor</th><th scope="col" class="c-veh n">Vehículos</th><th scope="col" class="c-state">Estado</th><th scope="col" class="c-kg n">kg CO₂</th><th scope="col" class="c-trips n">Viajes</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of page.items; track $index) {
                    <tr data-testid="provider-row">
                      <td data-l="NIT"><span class="tx" [class.na]="!p.taxId">{{ p.taxId ?? none }}</span></td>
                      <td data-l="Proveedor"><span class="tx" [attr.title]="p.name" [class.na]="!p.name">{{ p.name ?? none }}</span></td>
                      <td class="n" data-l="Vehículos">{{ count(p.vehicles) }}<small>{{ count(p.activeVehicles) }} {{ p.activeVehicles === 1 ? 'activo' : 'activos' }}</small></td>
                      <td data-l="Estado"><app-status-badge [label]="statusLabels[p.status]" [attr.title]="statusTexts[p.status]" /></td>
                      <td class="n" data-l="kg CO₂" data-testid="provider-kg"><span [class.na]="p.kgCo2 === null">{{ kg(p) }}</span></td>
                      <td class="n" data-l="Viajes" data-testid="provider-trips"><span [class.na]="p.trips === null">{{ trips(p) }}</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="foot"><app-pagination [page]="page" [always]="true" (pageChange)="facade.load({ page: $event })" /></div>
          }
        }
      </app-resource-state>
    </section>
  `,
})
export class VehicleProvidersComponent {
  protected readonly facade = inject(VehicleProvidersFacade);
  private readonly access = inject(AccessPolicy);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly anchor = viewChild<ElementRef<HTMLElement>>('rowsAnchor');

  /** Pide abrir el registro de un vehículo (el diálogo lo aloja la pantalla). */
  readonly register = output<Event>();

  protected readonly statusLabels = PROVIDER_STATUS_LABELS;
  protected readonly statusTexts = PROVIDER_STATUS_TEXTS;
  protected readonly none = NONE;
  protected readonly count = formatCount;
  protected readonly canManage = computed(() => this.access.can('vehicles:manage'));

  constructor() {
    reloadOnContextChange(() => this.facade.load());

    // Las filas por página salen del alto que queda en el área de contenido (sin scroll interno).
    effect((onCleanup) => {
      const anchor = this.anchor()?.nativeElement;

      if (!anchor) return;

      const stop = watchFit(this.host.nativeElement, anchor, Array.from(this.host.nativeElement.querySelectorAll('.tools')), (below) => untracked(() => this.facade.setPageSize(below === null ? PROVIDERS_DEFAULT_ROWS : providerRowsFor(below))));

      onCleanup(stop);
    });
  }

  /** kg sin dato (no se pidieron o no hay viajes calculados) se muestran «—», nunca 0. */
  protected kg(p: VehicleProvider): string {
    return p.kgCo2 === null ? NONE : scopeKgText(p.kgCo2);
  }

  protected trips(p: VehicleProvider): string {
    return p.trips === null ? NONE : formatCount(p.trips);
  }
}
