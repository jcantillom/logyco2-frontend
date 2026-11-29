import { ComponentFixture, TestBed } from '@angular/core/testing';
import { methodology, methodologyRef } from '../../../testing/methodology';
import { MethodologySectionComponent } from './methodology-section.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('MethodologySectionComponent', () => {
  let fixture: ComponentFixture<MethodologySectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): Element | null => el().querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MethodologySectionComponent] });
    fixture = TestBed.createComponent(MethodologySectionComponent);
    fixture.componentRef.setInput('methodology', methodology());
    fixture.componentRef.setInput('ref', methodologyRef());
    fixture.componentRef.setInput('status', 'ready');
    fixture.detectChanges();
  });

  it('resume versión, alcance TTW, unidad en kg de CO₂ (no CO₂e) y de dónde sale el dato', () => {
    expect(text(q('method-version'))).toContain('Versión 1.0.0');
    expect(text(q('method-scope'))).toContain('TTW');
    expect(text(q('method-unit'))).toContain('kg de CO₂ (no CO₂e)');
    expect(text(q('method-origins'))).toContain('Consumo real');
  });

  it('el estado de revisión sale tal cual («Pendiente de aprobación por LOGYCA») y no afirma conformidad con ninguna norma', () => {
    expect(text(q('method-review'))).toBe('Pendiente de aprobación por LOGYCA');
    expect(text(q('method-claims'))).toContain('no debe presentarse como aprobada');
    expect(text(q('method-not-claimed'))).toContain('No se declara conformidad ni certificación con ISO 14083.');
    expect(el().textContent).not.toMatch(/conforme a|cumple con|certificad[oa] ISO/i);
  });

  it('el botón abre el detalle completo (el diálogo del Resumen)', () => {
    let opened = 0;

    fixture.componentInstance.open.subscribe(() => opened++);
    (q('method-open') as HTMLButtonElement).click();

    expect(opened).toBe(1);
    expect(text(q('method-open'))).toBe('Ver la metodología completa');
  });
});
