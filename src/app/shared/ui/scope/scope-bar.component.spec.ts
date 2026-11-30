import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildScope, unclassifiedOnlyDto } from '../../../../testing/scope';
import { toScopeBreakdown } from '../../../infrastructure/mappers/scope.mappers';
import { ScopeBarComponent } from './scope-bar.component';

describe('ScopeBarComponent', () => {
  let fixture: ComponentFixture<ScopeBarComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const segs = (): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>('[data-testid^="scope-seg-"]'));

  const render = (scope = buildScope(), legend = false): void => {
    fixture = TestBed.createComponent(ScopeBarComponent);
    fixture.componentRef.setInput('scope', scope);
    fixture.componentRef.setInput('legend', legend);
    fixture.detectChanges();
  };

  it('draws one segment per scope with kg, sized by the server pct, each with a tooltip text', () => {
    render();

    expect(segs().length).toBe(3);
    expect(segs().map((s) => s.style.flex)).toEqual(['20 1 0px', '40 1 0px', '40 1 0px']);
    expect(segs()[0].getAttribute('data-tip')).toContain('Alcance 1');
    expect(segs()[0].getAttribute('data-tip')).toContain('1.050 kg CO₂');
    expect(segs()[0].getAttribute('data-tip')).toContain('2 viajes');
    expect(segs()[0].getAttribute('data-tip')).toContain('20,0 %');
  });

  it('exposes a readable summary instead of relying on color', () => {
    render();

    expect(el().querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Alcance 1 20,0 %, Alcance 3 · categoría 4 40,0 %, Sin clasificar 40,0 %');
  });

  it('skips scopes without kg (a 100 % unclassified bar has a single segment)', () => {
    render(toScopeBreakdown(unclassifiedOnlyDto())!);

    expect(segs().map((s) => s.getAttribute('data-testid'))).toEqual(['scope-seg-UNCLASSIFIED']);
  });

  it('shows the legend only when asked', () => {
    render();
    expect(el().querySelector('[data-testid="scope-legend"]')).toBeNull();

    render(buildScope(), true);
    expect(el().querySelector('[data-testid="scope-legend"]')?.textContent?.replace(/\s+/g, ' ')).toContain('Sin clasificar 40,0 %');
  });
});
