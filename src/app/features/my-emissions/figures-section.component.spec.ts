import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { buildFootprint, completeTotals, emptyTotals } from '../../../testing/footprint';
import { dataOriginShare, inventoryCoverage } from '../../../testing/methodology';
import { buildAppliedFactors, buildIntensity, indicatorDto, intensityDto } from '../../../testing/my-emissions';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { AppError } from '../../core/errors/app-error';
import { FiguresSectionComponent } from './figures-section.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const FOOTPRINT = buildFootprint({ totals: completeTotals({ kgCo2: 5250, tripsCalculated: 10 }), dataOriginShare: dataOriginShare(), inventoryCoverage: inventoryCoverage() });

describe('FiguresSectionComponent (Cifras)', () => {
  let fixture: ComponentFixture<FiguresSectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): Element | null => el().querySelector(`[data-testid="${id}"]`);
  const ready = { footprint: FOOTPRINT, footprintStatus: 'ready', intensity: buildIntensity(), intensityStatus: 'ready' };

  function render(inputs: Record<string, unknown>, roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [FiguresSectionComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles as never)] }), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(FiguresSectionComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
  }

  it('cuatro tarjetas: kg con su equivalente en t, viajes, distancia y carga con los viajes que las componen (es-CO)', () => {
    render(ready);

    expect(text(q('figure-kg'))).toContain('5.250 kg CO₂');
    expect(text(q('figure-kg'))).toContain('5,25 t CO₂');
    expect(text(q('figure-trips'))).toContain('10 viajes');
    expect(text(q('figure-distance'))).toContain('3.889 km');
    expect(text(q('figure-distance'))).toContain('de 9 viajes con distancia válida');
    expect(text(q('figure-cargo'))).toContain('74,25 t');
    expect(text(q('figure-cargo'))).toContain('de 6 viajes con carga válida');
  });

  it('desglose por combustible con nombres de pantalla y sin claves internas', () => {
    render(ready);
    const rows = Array.from(el().querySelectorAll('[data-testid="by-fuel"] tbody tr'));

    expect(rows.map((r) => text(r.querySelector('th')))).toEqual(['Diésel', 'Gas natural']);
    expect(text(rows[0])).toContain('4.200');
    expect(text(rows[0])).toContain('80,0 %');
    expect(el().textContent).not.toMatch(/DIESEL_B2|NATURAL_GAS|kg_CO2/);
  });

  it('cada fila lleva una barra con el % del servidor (decorativa: el número va en la tabla)', () => {
    render(ready);
    const bar = el().querySelector<HTMLElement>('[data-testid="by-fuel"] tbody tr .trk i')!;

    expect(bar.style.width).toBe('80%');
    expect(bar.closest('.trk')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('configuración: las 6 mayores más «Otras» que suma el resto; con más alto de ventana se muestran más filas', () => {
    render(ready);
    const rows = Array.from(el().querySelectorAll('[data-testid="by-configuration"] tbody tr'));

    expect(rows.length).toBe(7);
    expect(text(rows[0].querySelector('th'))).toBe('Tractocamión 3S3C3S3');
    expect(text(rows[6])).toContain('Otras');
    expect(text(rows[6])).toContain('350');
    expect(text(rows[6])).toContain('—'); // sin kg CO₂/km: mezcla viajes con y sin distancia

    fixture.componentRef.setInput('topRows', 10);
    fixture.detectChanges();
    expect(Array.from(el().querySelectorAll('[data-testid="by-configuration"] tbody tr')).map((r) => text(r.querySelector('th')))).not.toContain('Otras');
  });

  it('origen del dato: barra con el reparto, leyenda de mayor a menor y el aviso de que es declarado (nunca «verificado»)', () => {
    render(ready);
    const labels = Array.from(el().querySelectorAll('[data-testid="figures-origin"] .legend .lbl')).map((l) => text(l));

    expect(labels[0]).toBe('Consumo real');
    expect(labels.at(-1)).toBe('Rendimiento medido por la empresa'); // 0 % al final
    expect(text(q('figures-origin'))).toContain('50,0 %');
    expect(q('figures-origin')?.querySelector('.bar')?.getAttribute('aria-label')).toContain('Consumo real 50,0 %');
    expect(el().querySelectorAll('[data-testid="figures-origin"] .bar i').length).toBe(3); // el de 0 % no dibuja tramo
    expect(text(q('figures-verification'))).toBe('Dato declarado por la empresa; no verificado por un tercero');
  });

  it('cobertura: anillo con el % del servidor, calculados de elegibles y la salvedad de que es por viajes', () => {
    render(ready);

    expect(q('coverage-ring')?.getAttribute('aria-label')).toBe('Cobertura: 66,7 %');
    expect(text(q('coverage-line'))).toBe('12 de 18 viajes elegibles calculados');
    expect(text(q('figures-coverage'))).toContain('no necesariamente representa el porcentaje de emisiones cubiertas');
  });

  it('nota de lo que aún no se calcula (chip) y enlace a los pendientes para quien puede cargar', () => {
    render(ready);

    expect(text(q('figures-pending'))).toBe('Aún no se calcula 6 viajes: 4 pendientes de datos y 2 bloqueados. No están sumados en estas cifras.');
    expect(q('figures-pending-link')?.getAttribute('href')).toBe('/operaciones?view=pending');
  });

  it('sin pendientes ni bloqueados no hay nota ni enlace; un visualizador no ve el enlace', () => {
    render({ ...ready, footprint: buildFootprint({ totals: completeTotals(), inventoryCoverage: { ...inventoryCoverage(), pendingTrips: 0, blockedTrips: 0 } }) });
    expect([q('figures-pending'), q('figures-pending-link')]).toEqual([null, null]);

    TestBed.resetTestingModule();
    render(ready, ['ORG_VIEWER']);
    expect(q('figures-pending')).not.toBeNull();
    expect(q('figures-pending-link')).toBeNull();
  });

  it('periodo sin viajes contabilizados: estado vacío con enlace a Cargar información (quien puede cargar)', () => {
    render({ footprint: buildFootprint({ totals: emptyTotals(), inventoryCoverage: null, dataOriginShare: null }), footprintStatus: 'ready' });

    expect(text(q('figures-empty'))).toContain('No hay viajes contabilizados en este periodo.');
    expect(el().querySelector<HTMLAnchorElement>('[data-testid="figures-empty"] a')?.getAttribute('href')).toBe('/cargas');
    expect(q('figures-stats')).toBeNull();
  });

  it('periodo vacío para un visualizador: sin enlace a cargas (no puede cargar)', () => {
    render({ footprint: buildFootprint({ totals: emptyTotals() }), footprintStatus: 'ready' }, ['ORG_VIEWER']);

    expect(el().querySelector('[data-testid="figures-empty"] a')).toBeNull();
  });

  it('si falla la intensidad, las cifras de la huella siguen y solo esa parte muestra su error con «Reintentar»', () => {
    render({ footprint: FOOTPRINT, footprintStatus: 'ready', intensityStatus: 'error', intensityError: new AppError('server', 'X', 500, 'Error del servidor.') });
    let retried = 0;

    fixture.componentInstance.retryIntensity.subscribe(() => retried++);

    expect(text(q('figure-kg'))).toContain('5.250 kg CO₂');
    expect(text(q('figures-intensity-error'))).toContain('Error del servidor.');
    expect(q('by-fuel')).toBeNull();
    el().querySelector<HTMLButtonElement>('[data-testid="figures-intensity-error"] button')!.click();
    expect(retried).toBe(1);
  });

  it('error de la huella: error de sección con «Reintentar» y sin cifras', () => {
    render({ footprintStatus: 'error', footprintError: new AppError('server', 'X', 500, 'No se pudo cargar.') });
    let retried = 0;

    fixture.componentInstance.retryFootprint.subscribe(() => retried++);
    el().querySelector<HTMLButtonElement>('[data-testid="section-retry"]')!.click();

    expect(text(q('section-error'))).toContain('No se pudo cargar.');
    expect(retried).toBe(1);
    expect(q('figures-stats')).toBeNull();
  });

  it('cargando: esqueleto accesible, sin cifras', () => {
    render({ footprintStatus: 'loading' });

    expect(q('section-loading')?.getAttribute('aria-busy')).toBe('true');
    expect(q('figures-stats')).toBeNull();
  });

  it('franja de intensidad en Cifras: los tres indicadores con valor, unidad y su cobertura corta, y la variación si es comparable', () => {
    render(ready);

    expect(text(q('strip-perKm'))).toContain('1,23 kg CO₂/km');
    expect(text(q('strip-perKm')?.querySelector('[data-testid="strip-coverage"]'))).toContain('90,0 %');
    expect((q('strip-perKm')?.querySelector('.trk i') as HTMLElement).style.width).toBe('90%'); // barra fina con el % del servidor
    expect(q('strip-perKm')?.getAttribute('title')).toBe('9 viajes · 90,0 % de los viajes · 91,5 % de los kg'); // el detalle, a pedido
    expect(text(q('strip-perTrip'))).toContain('525 kg CO₂/viaje');
    expect(text(q('strip-perTonneKm'))).toContain('0,0321 kg CO₂/t·km');
    expect(text(q('strip-delta'))).toContain('−5,0 %');
    expect(text(q('figure-kg'))).not.toContain('kg CO₂/km');
  });

  it('cobertura < 50 %: «n/a» con «Cobertura de distancia insuficiente (<50 %)» a la vista, nunca la cifra', () => {
    const dto = intensityDto();

    render({ ...ready, intensity: buildIntensity({ intensity: { ...dto.intensity, per_km: indicatorDto({ value: 2.5, qualifying_trips: 4, qualifying_trips_pct: 40, qualifying_kg_pct: 35 }) } }) });
    const km = q('strip-perKm')!;

    expect(km.getAttribute('data-state')).toBe('insufficient');
    expect(text(km)).toContain('n/a');
    expect(text(km)).toContain('Cobertura de distancia insuficiente (<50 %)');
    expect(km.textContent).not.toContain('2,5');
    expect(q('strip-delta')).toBeNull();
  });

  it('valor null: «n/a» con el motivo del servidor', () => {
    const dto = intensityDto();

    render({ ...ready, intensity: buildIntensity({ intensity: { ...dto.intensity, per_tonne_km: indicatorDto({ value: null, qualifying_trips: 0, qualifying_trips_pct: 0, qualifying_kg_pct: 0, reason: 'Ningún viaje del periodo tiene carga válida.' }) } }) });

    expect(q('strip-perTonneKm')!.getAttribute('data-state')).toBe('none');
    expect(text(q('strip-perTonneKm'))).toContain('Ningún viaje del periodo tiene carga válida.');
  });

  it('a pedido («Cómo se calcula»): la definición del servidor de cada indicador con su cobertura completa, el periodo anterior y que no hay referentes externos', () => {
    render(ready);
    const defs = text(q('strip-definitions'));

    expect(defs).toContain('Σ kg CO₂ ÷ Σ km de los viajes con distancia válida.');
    expect(defs).toContain('9 viajes · 90,0 % de los viajes · 91,5 % de los kg.');
    expect(text(q('comparison-previous'))).toBe('1,30 kg CO₂/km');
    expect(text(q('comparison'))).toContain('Periodo anterior.');
    expect(text(q('figures-intensity'))).toContain('no se comparan con referentes externos');
    expect(q('strip-definitions')?.closest('[popover]')?.matches(':popover-open')).toBeFalse();
  });

  it('comparación no disponible o con cobertura distinta (> 10 puntos): sin variación y con el motivo a pedido', () => {
    const dto = intensityDto();

    render({ ...ready, intensity: buildIntensity({ comparison: { ...dto.comparison, available: false, reason: 'No es comparable.', previous_kg_per_km: null, delta_abs: null, delta_pct: null } }) });
    expect(q('strip-delta')).toBeNull();
    expect(text(q('comparison-note'))).toBe('No es comparable.');

    fixture.componentRef.setInput('intensity', buildIntensity({ comparison: { ...dto.comparison, previous_qualifying_trips_pct: 60 } }));
    fixture.detectChanges();
    expect(q('strip-delta')).toBeNull();
    expect(text(q('comparison-note'))).toContain('cobertura de distancia cambió más de 10 puntos');
  });

  it('«De dónde sale la distancia» a pedido: cada fuente dice si es declarada o calculada; solo ruta y promedio por municipio son «aproximada»', () => {
    render(ready);
    const items = Array.from(el().querySelectorAll('[data-testid="distance-sources"] li'));

    expect(items.length).toBeGreaterThan(0);
    for (const li of items) {
      const approx = li.querySelector('[data-testid="route-approx"]') !== null;
      const label = text(li.querySelector('b')).toLowerCase();

      expect(approx).withContext(label).toBe(label.includes('ruta') || label.includes('promedio'));
    }
  });

  it('frases de lectura calculadas de los datos: lo que concentra el combustible y la mayor intensidad por configuración', () => {
    render(ready);

    expect(text(q('fuel-takeaway'))).toBe('Diésel concentra el 80,0 % de tus emisiones.');
    expect(text(q('configuration-takeaway'))).toMatch(/^(Mayor intensidad: .+ · \d+,\d{2} kg CO₂\/km\.|.+ (concentra el|es lo que más aporta).+)$/);
  });

  it('bloque de metodología en el panel de combustible: versión y alcance, factor principal con su fuente, fuente de la distancia y acceso a Metodología', () => {
    render({ ...ready, footprint: buildFootprint({ totals: completeTotals({ kgCo2: 5250, tripsCalculated: 10 }), dataOriginShare: dataOriginShare(), inventoryCoverage: inventoryCoverage(), methodology: { id: 'LGC-CO2-TTW', version: '1.0.0', scopeLabel: 'TTW', unit: 'kg de CO₂ (no CO₂e)', hasEstimates: true } }), factors: buildAppliedFactors() });
    let opened = 0;

    fixture.componentInstance.openMethod.subscribe(() => opened++);

    expect(text(q('method-line'))).toBe('Versión 1.0.0 · TTW');
    expect(text(q('factor-line'))).toMatch(/\d+,\d+ kg CO₂\/(gal|m³)/); // valor exacto del servidor con coma es-CO
    expect(text(q('distance-line'))).toMatch(/ · \d+,\d %$/);
    el().querySelector<HTMLButtonElement>('[data-testid="method-link"]')!.click();
    expect(opened).toBe(1);
  });

  it('sin factores ni metodología del servidor, el bloque omite esas líneas (no inventa)', () => {
    render(ready);

    expect(q('factor-line')).toBeNull();
    expect(q('method-line')).toBeNull();
    expect(q('method-link')).not.toBeNull();
  });
});
