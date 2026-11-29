import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { CompanyActivityComponent } from './company-activity.component';

describe('CompanyActivityComponent: «Tu empresa en LoGyCO₂»', () => {
  let http: HttpTestingController;

  function render(roles: string[]) {
    TestBed.configureTestingModule({ imports: [CompanyActivityComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CompanyActivityComponent);
    fixture.detectChanges();

    return fixture;
  }
  const hit = (suffix: string) => http.match((r) => r.url.endsWith(suffix));

  it('muestra los totales reales (es-CO), el periodo con datos y enlaces a donde se gestionan', () => {
    const fixture = render(['ORG_ADMIN']);

    hit('/vehicles/summary').forEach((r) => r.flush({ data: { registered: 1926, inactive: 0 }, meta: {} }));
    hit('/imports/counts').forEach((r) => r.flush({ data: { total: 1, in_progress: 0, completed: 1, failed: 0, vehicles_pending: 0, rows_read: 63433 }, meta: {} }));
    hit('/imports/periods').forEach((r) => r.flush({ data: [{ period_from: '2025-01-01', period_to: '2025-12-31', imports: 1, rows_read: 63433 }], meta: {} }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = el.querySelector('[data-testid="company-activity"]')!.textContent!;

    expect(text).toContain('1.926');
    expect(text).toContain('Vehículos registrados');
    expect(text).toContain('Todos activos.');
    expect(text).toContain('63.433');
    expect(el.querySelector('[data-testid="activity-range"]')!.textContent).toContain('2025');
    expect(Array.from(el.querySelectorAll('li a')).map((a) => a.getAttribute('href'))).toEqual(['/vehiculos', '/cargas', '/operaciones']);
  });

  it('sin permiso de cargas ni de vehículos no pide nada y no muestra cifras', () => {
    const fixture = render([]);

    expect(hit('/vehicles/summary').length + hit('/imports/counts').length + hit('/imports/periods').length).toBe(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="company-activity"]')).toBeNull();
  });
});
