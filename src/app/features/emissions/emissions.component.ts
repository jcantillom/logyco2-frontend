import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TabItem, TabStripComponent } from '../../shared/ui/tabs/tab-strip.component';
import { EmissionsFacade } from './emissions.facade';
import { FactorCardComponent } from './factor-card.component';
import { FormulasComponent } from './formulas.component';
import { KeyConceptsComponent } from './key-concepts.component';
import { SimulatorComponent } from './simulator.component';
import { VehicleCatalogComponent } from './vehicle-catalog.component';

type GuideTab = 'vehicles' | 'calculator';

/** Pestañas de la guía: qué se mueve (vehículos) y cómo se calcula (calculadora con sus fórmulas, el factor de emisión y los conceptos clave). */
const TABS: readonly (TabItem & { readonly id: GuideTab })[] = [
  { id: 'vehicles', label: 'Vehículos' },
  { id: 'calculator', label: 'Calculadora CO₂' },
];

/** `?tab=` → pestaña; los nombres de las pestañas que ya no existen abren la calculadora. */
const TAB_PARAMS: Readonly<Record<string, GuideTab>> = { vehiculos: 'vehicles', calculadora: 'calculator', simulador: 'calculator', formulas: 'calculator', factores: 'calculator', conceptos: 'calculator' };

/**
 * «Cálculo de emisiones» (guía de cálculo y vehículos de carga): pestañas «Vehículos» y «Calculadora CO₂» (el simulador, las fórmulas con los
 * valores calculados, el factor de emisión y los conceptos clave en una sola vista), de modo que cada una cabe en la pantalla sin scroll. Las
 * secciones permanecen montadas (las inactivas, ocultas): el simulador conserva lo digitado y el combustible elegido se mantiene sincronizado
 * entre el factor y la calculadora. `?tab=` acepta `vehiculos` y `calculadora`; los nombres de pestañas anteriores (`simulador`, `formulas`,
 * `factores`, `conceptos`) abren la calculadora.
 */
@Component({
  selector: 'app-emissions',
  imports: [TabStripComponent, VehicleCatalogComponent, FormulasComponent, FactorCardComponent, SimulatorComponent, KeyConceptsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1 1 0; container: emissions / inline-size; }
    .page { display: flex; flex-direction: column; gap: clamp(8px, 1.4vh, 14px); }
    .head h1 { margin: 0; font-size: clamp(1.3rem, 2.2vw, 1.8rem); line-height: 1.2; letter-spacing: -0.03em; color: var(--c-head); }
    .head p { margin: 2px 0 0; color: var(--c-mu); font-size: clamp(0.8rem, 0.9vw, 0.95rem); }
    .panel { min-width: 0; }
    .panel > [hidden] { display: none; }
    /* «Calculadora CO₂»: dos columnas independientes (calculadora y conceptos; factor y fórmulas). Apiladas en pantallas angostas. */
    .calc { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(8px, 1.4vh, 14px); align-items: start; }
    .col { display: flex; flex-direction: column; gap: clamp(8px, 1.4vh, 14px); min-width: 0; }
    @container emissions (max-width: 799px) { .calc { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <div class="page">
      <header class="head">
        <h1>Cálculo de emisiones</h1>
        <p>Guía de cálculo y vehículos de carga: conoce los tipos de camiones y cómo LoGyCO₂ calcula las emisiones de CO₂ del transporte de carga</p>
      </header>

      <app-tab-strip [tabs]="tabs" [selected]="tab()" ariaLabel="Secciones de la guía de cálculo" idBase="calc" (selectedChange)="select($event)" />
      <div class="panel" id="calc-panel" role="tabpanel" [attr.aria-labelledby]="'calc-tab-' + tab()">
        <div [hidden]="tab() !== 'vehicles'"><app-vehicle-catalog /></div>
        <div class="calc" [hidden]="tab() !== 'calculator'">
          <div class="col"><app-emissions-simulator /><app-key-concepts /></div>
          <div class="col"><app-factor-card /><app-formulas /></div>
        </div>
      </div>
    </div>
  `,
})
export class EmissionsComponent {
  private readonly facade = inject(EmissionsFacade);
  protected readonly tabs = TABS;
  protected readonly tab = signal<GuideTab>(TAB_PARAMS[inject(ActivatedRoute).snapshot.queryParamMap.get('tab') ?? ''] ?? 'vehicles');

  constructor() {
    this.facade.loadVehicles();
    this.facade.loadFuels();
  }

  protected select(id: string): void {
    this.tab.set(id as GuideTab);
  }
}
