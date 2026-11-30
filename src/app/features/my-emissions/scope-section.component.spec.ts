import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { buildIntensity } from '../../../testing/my-emissions';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { scopeDto, unclassifiedOnlyDto } from '../../../testing/scope';
import { SessionStore } from '../../core/auth/session.store';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { IntensityReport } from '../../domain/models/my-emissions';
import { ScopeSectionComponent } from './scope-section.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const WITH_SCOPE = buildIntensity({ by_scope: scopeDto() });

describe('ScopeSectionComponent', () => {
  let fixture: ComponentFixture<ScopeSectionComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): HTMLElement | null => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);

  function render(report: IntensityReport | null = WITH_SCOPE, status: ResourceStatus = 'ready', roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [ScopeSectionComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles as never)] }), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(ScopeSectionComponent);
    fixture.componentRef.setInput('report', report);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
  }

  it('shows kg, trips and the server percentage of each scope and a total that is the server total', () => {
    render();

    expect(text(q('scope-row-SCOPE_1'))).toContain('Alcance 1');
    expect(text(q('scope-row-SCOPE_1'))).toContain('1.050');
    expect(text(q('scope-row-SCOPE_1'))).toContain('2');
    expect(text(q('scope-row-SCOPE_1'))).toContain('20,0 %');
    expect(text(q('scope-row-SCOPE_3_CAT4'))).toContain('Alcance 3 · categoría 4');
    expect(text(q('scope-row-SCOPE_3_CAT4'))).toContain('40,0 %');
    expect(text(q('scope-row-UNCLASSIFIED'))).toContain('Sin clasificar');
    expect(Array.from(q('scope-total')!.children).map((c) => text(c))).toEqual(['Total', '5.250', '10', '100,0 %']);
  });

  it('the three percentages shown add up to 100,0', () => {
    render();

    const pcts = ['SCOPE_1', 'SCOPE_3_CAT4', 'UNCLASSIFIED'].map((s) => Number(text(q(`scope-row-${s}`)!.querySelector('td:last-child')).replace(' %', '').replace(',', '.')));

    expect(Math.round(pcts.reduce((a, b) => a + b, 0) * 10) / 10).toBe(100);
  });

  it('explains that the same trip can be in another company inventory under another scope without double counting', () => {
    render();

    expect(text(q('scope-note'))).toContain('otra empresa con otro alcance');
    expect(text(q('scope-note'))).toContain('No es doble conteo');
  });

  it('with unclassified emissions it points to Mis vehículos to declare ownership', () => {
    render();

    expect(text(q('scope-cta'))).toContain('4 viajes');
    expect(text(q('scope-cta'))).toContain('sin clasificar');
    expect(q('scope-cta-link')?.getAttribute('href')).toBe('/vehiculos');
  });

  it('today every vehicle is undeclared: 100 % unclassified, with the explanation and the call to action', () => {
    render(buildIntensity({ by_scope: unclassifiedOnlyDto() }));

    expect(text(q('scope-row-UNCLASSIFIED'))).toContain('100,0 %');
    expect(text(q('scope-cta'))).toContain('Declara en «Mis vehículos»');
    expect(q('scope-cta-link')).not.toBeNull();
  });

  it('without unclassified there is no call to action', () => {
    render(buildIntensity({ by_scope: scopeDto({ unclassified: { kg_co2: 0, trips: 0, pct: 0 }, scope_1: { kg_co2: 2000, trips: 4, pct: 38.1 }, scope_3_cat4: { kg_co2: 3250, trips: 6, pct: 61.9 } }) }));

    expect(q('scope-cta')).toBeNull();
    expect(q('scope-row-UNCLASSIFIED')?.classList).toContain('zero');
  });

  it('a viewer without access to vehicles sees the message but not the link', () => {
    render(WITH_SCOPE, 'ready', ['GUILD_VIEWER']);

    expect(q('scope-cta')).not.toBeNull();
    expect(q('scope-cta-link')).toBeNull();
  });

  it('with no kg in the period it shows the empty state and no invented split', () => {
    const none = { kg_co2: 0, trips: 0, pct: null };

    render(buildIntensity({ by_scope: { scope_1: none, scope_3_cat4: none, unclassified: none } }));

    expect(q('scope-empty')).not.toBeNull();
    expect(q('scope-table')).toBeNull();
  });

  it('loading shows the skeleton and error offers retry', () => {
    render(null, 'loading');
    expect(q('section-loading')).not.toBeNull();
  });

  it('error shows the catalog message with a retry that emits', () => {
    render(null, 'error');

    let retried = 0;

    fixture.componentInstance.retry.subscribe(() => retried++);
    q('section-retry')!.click();

    expect(retried).toBe(1);
  });

  it('only uses theme tokens (no hexadecimal or rgb colors)', () => {
    render();

    const styles = Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').join('');

    expect(styles.match(/#[0-9a-fA-F]{3,8}\b(?![^{]*\{)/g)).toBeNull();
    expect(fixture.nativeElement.outerHTML).not.toMatch(/#[0-9a-fA-F]{6}|rgb\(/);
  });
});
