import { ComponentFixture, TestBed } from '@angular/core/testing';
import { appliedFactorDto, buildAppliedFactors } from '../../../testing/my-emissions';
import { AppliedFactorsDto } from '../../infrastructure/dto/my-emissions.dto';
import { AppliedFactorsSectionComponent } from './applied-factors-section.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

describe('AppliedFactorsSectionComponent', () => {
  let fixture: ComponentFixture<AppliedFactorsSectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rows = (): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>('[data-testid="factor-row"]'));

  function render(dto: Partial<AppliedFactorsDto> = {}): void {
    TestBed.configureTestingModule({ imports: [AppliedFactorsSectionComponent] });
    fixture = TestBed.createComponent(AppliedFactorsSectionComponent);
    fixture.componentRef.setInput('data', buildAppliedFactors(dto));
    fixture.componentRef.setInput('status', 'ready');
    fixture.detectChanges();
  }

  it('una fila por factor con combustible, valor exacto y unidad, fuente, documento, año, estado, viajes y kg', () => {
    render();
    const first = rows()[0];

    expect(text(first.querySelector('th'))).toContain('Diésel');
    expect(text(first.querySelector('[data-testid="factor-value"]')?.parentElement ?? null)).toBe('10,1800 kg CO₂/gal');
    expect(text(first.querySelector('[data-testid="factor-document"]'))).toBe('FECOC 2016, tabla 6, p. 41Tabla 6 · p. 41 · versión FECOC-2016-v1');
    expect(text(first)).toContain('FECOC 2016');
    expect(text(first)).toContain('2016');
    expect(text(first.querySelector('[data-testid="factor-status"]'))).toBe('Vigente');
    expect(text(first)).toContain('8 viajes80,0 %');
    expect(text(first)).toContain('4.20080,0 %');
  });

  it('el valor del factor se muestra tal cual lo guardó el viaje (no se redondea)', () => {
    render({ factors: [appliedFactorDto({ value: '10.1800' }), appliedFactorDto({ value: '10.18049' })] });

    expect(rows().map((r) => text(r.querySelector('[data-testid="factor-value"]')))).toEqual(['10,1800', '10,18049']);
  });

  it('sin cruzar con la tabla: fila marcada «No identificado», sin versión, tabla, página ni estado inventados y con la explicación', () => {
    render();
    const unmatched = rows()[2];

    expect(unmatched.classList.contains('off')).toBeTrue();
    expect(text(unmatched.querySelector('[data-testid="factor-status"]'))).toBe('No identificado');
    expect(text(unmatched.querySelector('[data-testid="factor-document"]'))).toContain('—');
    expect(unmatched.textContent).not.toMatch(/versión|Vigente|Anterior/);
    expect(text(el().querySelector('[data-testid="factors-unmatched"]'))).toContain('no se pueden confirmar');
  });

  it('avisa cuando el periodo mezcla dos valores del mismo combustible, sin promediarlos', () => {
    render();

    expect(text(el().querySelector('[data-testid="factors-mixed"]'))).toContain('valores distintos del factor de Diésel');
  });

  it('sin claves internas ni unidades crudas en ninguna parte', () => {
    render();

    expect(el().textContent).not.toMatch(/DIESEL_B2|NATURAL_GAS|kg_CO2/);
  });

  it('muestra el total y el alcance TTW del servidor', () => {
    render();

    expect(text(el())).toContain('Total: 10 viajes · 5.250 kg CO₂. TTW: CO₂ en kg (no CO₂e).');
  });

  it('el enlace a la fuente solo aparece con una URL http(s)', () => {
    render({ factors: [appliedFactorDto({ source_url: 'https://fuente.example/doc' }), appliedFactorDto({ source_url: 'javascript:alert(1)' })] });
    const links = el().querySelectorAll<HTMLAnchorElement>('tbody a');

    expect(links.length).toBe(1);
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('sin factores: mensaje claro', () => {
    render({ factors: [], total_trips: 0, total_kg_co2: 0 });

    expect(text(el().querySelector('[data-testid="factors-empty"]'))).toContain('Ningún viaje contabilizado usó un factor');
  });

  it('pagina con tamaño fijo (sin scroll): 3 factores con página de 2 → «1–2 de 3», siguiente y anterior', () => {
    render();
    fixture.componentRef.setInput('pageSize', 2);
    fixture.detectChanges();
    const page = (): string => (el().querySelector('[data-testid="factors-page"]')?.textContent ?? '').trim();

    expect([rows().length, page()]).toEqual([2, '1–2 de 3']);
    expect((el().querySelector('[data-testid="factors-prev"]') as HTMLButtonElement).disabled).toBeTrue();
    (el().querySelector('[data-testid="factors-next"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect([rows().length, page()]).toEqual([1, '3–3 de 3']);
    expect((el().querySelector('[data-testid="factors-next"]') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('con pocos factores no hay paginador', () => {
    render();

    expect(el().querySelector('[data-testid="factors-page"]')).toBeNull();
  });

  it('la tabla no tiene scroll interno: las columnas anchas se reducen por consulta de contenedor', () => {
    render();
    const wrap = el().querySelector('[data-testid="factors"]') as HTMLElement;

    expect(getComputedStyle(wrap).overflowX).toBe('visible');
    expect(getComputedStyle(wrap).containerType).toBe('inline-size');
  });
});
