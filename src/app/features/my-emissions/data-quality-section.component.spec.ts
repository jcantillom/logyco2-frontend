import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { buildFootprint, completeTotals } from '../../../testing/footprint';
import { dataOriginShare, inventoryCoverage } from '../../../testing/methodology';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { DataQualitySectionComponent } from './data-quality-section.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const FOOTPRINT = buildFootprint({ totals: completeTotals(), dataOriginShare: dataOriginShare(), inventoryCoverage: inventoryCoverage() });

describe('DataQualitySectionComponent', () => {
  let fixture: ComponentFixture<DataQualitySectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): Element | null => el().querySelector(`[data-testid="${id}"]`);

  function render(footprint = FOOTPRINT, roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [DataQualitySectionComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles as never)] }), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(DataQualitySectionComponent);
    fixture.componentRef.setInput('footprint', footprint);
    fixture.componentRef.setInput('status', 'ready');
    fixture.detectChanges();
  }

  it('¿qué tan confiable es? cobertura: calculados de elegibles con el estado de cada viaje elegible, y anillo con el % del servidor', () => {
    render();

    expect([q('coverage-calculated'), q('coverage-pending'), q('coverage-blocked'), q('coverage-eligible')].map((c) => text(c))).toEqual(['12', '4', '2', '18']);
    expect(text(q('coverage-pct'))).toBe('66,7 %');
    expect(q('coverage-ring')?.getAttribute('aria-label')).toBe('Cobertura: 66,7 %');
    expect(q('quality-coverage')?.textContent).not.toMatch(/Alta|Media|Referencial/); // el servidor no clasifica la confianza: no se inventa
  });

  it('¿de dónde sale cada dato? barra y leyenda de mayor a menor con % y viajes; el significado de los orígenes con peso; los de 0 % atenuados', () => {
    render();
    const labels = Array.from(el().querySelectorAll('[data-testid="quality-origin"] .origins b')).map((b) => text(b));

    expect(labels[0]).toBe('Consumo real');
    expect(labels.at(-1)).toBe('Rendimiento medido por la empresa');
    expect(text(q('quality-origin'))).toContain('50,0 %');
    expect(text(q('quality-origin'))).toContain('4 viajes');
    expect(text(q('quality-origin'))).toContain('El archivo trae el combustible consumido.');
    expect(el().querySelector('[data-testid="quality-origin"] li.zero')).not.toBeNull();
    expect(q('quality-origin')?.querySelector('.bar')?.getAttribute('aria-label')).toContain('Consumo real 50,0 %');
    expect(el().querySelectorAll('[data-testid="quality-origin"] .bar i').length).toBe(3); // el de 0 % no dibuja tramo
  });

  it('¿qué te falta? pendientes y bloqueados enlazan a Viajes pendientes; los retenidos a la revisión en Cargar información (quien puede cargar); duplicados y anulados en una línea', () => {
    render();

    expect(text(q('quality-pending'))).toContain('4 viajes pendientes de datos: aún no suman.');
    expect(text(q('quality-blocked'))).toContain('2 viajes bloqueados');
    expect(text(q('quality-held'))).toContain('3 viajes retenidos por posible duplicado');
    expect(q('quality-link-pending')?.getAttribute('href')).toBe('/operaciones?view=pending');
    expect(q('quality-link-held')?.getAttribute('href')).toBe('/cargas?revisar=duplicados');
    expect(text(q('quality-excluded'))).toContain('1 viaje duplicados');
  });

  it('quien no puede cargar ve los pendientes pero no el enlace a la revisión de retenidos (Cargas exige imports:create)', () => {
    render(FOOTPRINT, ['ORG_VIEWER']);

    expect(q('quality-link-pending')).not.toBeNull();
    expect(q('quality-link-held')).toBeNull();
    expect(q('quality-held')).not.toBeNull();
  });

  it('una sola nota de honestidad: dato declarado (nunca «verificado»), lo estimado no es medido y la cobertura es por viajes', () => {
    render();

    expect(text(q('quality-verification'))).toBe('Dato declarado por la empresa; no verificado por un tercero');
    expect(text(q('quality-honesty'))).toContain('Lo estimado no es medido.');
    expect(text(q('quality-caveat'))).toContain('no necesariamente representa el porcentaje de emisiones cubiertas');
  });

  it('todo calculado y sin retenidos: «Todo lo elegible está calculado» y ninguna acción', () => {
    render(buildFootprint({ totals: completeTotals(), inventoryCoverage: { ...inventoryCoverage(), pendingTrips: 0, blockedTrips: 0, excluded: { heldTrips: 0, duplicateTrips: 0, voidedTrips: 0 } } }));

    expect(text(q('quality-complete'))).toBe('Todo lo elegible está calculado.');
    expect([q('quality-pending'), q('quality-held'), q('quality-link-pending'), q('quality-excluded')]).toEqual([null, null, null, null]);
  });
});
