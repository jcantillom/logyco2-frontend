import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BI_URL, FAKE_REPORT_URL, biCompanyDto, biDashboardDto } from '../../../testing/analytics-bi';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { routes } from '../../app.routes';
import { SessionStore } from '../../core/auth/session.store';
import { BiDashboardDto } from '../../infrastructure/dto/analytics-bi.dto';
import { NAV_ITEMS } from '../../shared/layouts/nav-items';
import { AnalyticsBiComponent } from './analytics-bi.component';

describe('AnalyticsBiComponent (empresa)', () => {
  let fixture: ComponentFixture<AnalyticsBiComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (s: string): void => {
    q(s)!.click();
    fixture.detectChanges();
  };

  function render(dashboards: readonly BiDashboardDto[] = [biDashboardDto()], lastDataChange: string | null = null, roles: string[] = ['ORG_VIEWER']): void {
    TestBed.configureTestingModule({ imports: [AnalyticsBiComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AnalyticsBiComponent);
    fixture.detectChanges();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto(dashboards, lastDataChange), meta: {} });
    fixture.detectChanges();
  }

  afterEach(() => http?.match(() => true));

  it('la ruta /analitica exige bi:read y cabe en una pantalla (fit); el menú la ofrece tras «Reportes» solo si la empresa tiene tableros', () => {
    const shell = routes.flatMap((r) => r.children ?? []).flatMap((r) => [r, ...(r.children ?? [])]);
    const route = shell.find((r) => r.path === 'analitica');

    expect(route?.data?.['fit']).toBeTrue();
    expect(route?.canActivate?.length).toBe(1);

    const labels = NAV_ITEMS.filter((i) => i.group === 'carbon').map((i) => i.label);
    const item = NAV_ITEMS.find((i) => i.path === '/analitica');

    expect(labels.indexOf('Analítica BI')).toBe(labels.indexOf('Reportes') + 1);
    expect([item?.requires, item?.when, item?.soon]).toEqual([['bi:read'], 'bi-dashboards', false]);
  });

  it('el informe va en un iframe con sandbox mínimo, referrerpolicy, título con el nombre y «Abrir en Power BI» con noopener; la pantalla de la empresa NO lleva aviso de privacidad ni pestañas de conexión', () => {
    render();
    const frame = q<HTMLIFrameElement>('[data-testid="frame"]')!;

    expect(frame.getAttribute('src')).toBe(FAKE_REPORT_URL);
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-popups allow-forms');
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.title).toContain('Tablero comercial');
    expect(q('[data-testid="open-powerbi"]')!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(q('[data-testid="privacy"]')).toBeNull();
    expect(el().textContent).not.toContain('públicos');
    for (const gone of ['tab-connection', 'create-form', 'create-token', 'feed-url', 'copy-script']) expect(q(`[data-testid="${gone}"]`)).withContext(gone).toBeNull();
    expect(el().textContent).not.toContain('Conexión de datos');
  });

  it('la frescura aparece solo si la empresa tiene una conexión de datos con clave vigente', () => {
    render([biDashboardDto()], null);
    expect(q('[data-testid="freshness"]')).toBeNull();
    TestBed.resetTestingModule();
    render([biDashboardDto()], '2026-11-28T15:15:00Z');
    expect(text('[data-testid="freshness"]')).toContain('Datos de la plataforma actualizados al');
  });

  it('sin tableros asignados dice que aún no hay disponibles y no dibuja ningún marco ni selector', () => {
    render([]);
    expect(q('[data-testid="frame"]')).toBeNull();
    expect(text('[data-testid="not-configured"]')).toContain('Aún no hay tableros disponibles para tu empresa');
    expect(q('app-tab-strip')).toBeNull();
  });

  it('una dirección rechazada por la validación del cliente no se enmarca', () => {
    render([biDashboardDto({ embed_url: 'https://evil.example/view?r=X' })]);
    expect(q('[data-testid="frame"]')).toBeNull();
    expect(text('[data-testid="not-configured"]')).toContain('no es válida');
  });

  it('con un solo tablero no hay selector; con varios, pestañas con el nombre que cambian el informe (flechas incluidas por la franja accesible)', () => {
    render([biDashboardDto()]);
    expect(q('app-tab-strip')).toBeNull();
    TestBed.resetTestingModule();
    render([biDashboardDto({ id: 'a', name: 'Comercial' }), biDashboardDto({ id: 'b', name: 'Operaciones', embed_url: 'https://app.powerbi.com/view?r=FAKE-2' })]);

    expect(Array.from(el().querySelectorAll('[role="tab"]')).map((t) => t.textContent?.trim())).toEqual(['Comercial', 'Operaciones']);
    expect(q<HTMLIFrameElement>('[data-testid="frame"]')!.getAttribute('src')).toBe(FAKE_REPORT_URL);
    click('[data-testid="tab-b"]');
    expect(q<HTMLIFrameElement>('[data-testid="frame"]')!.getAttribute('src')).toBe('https://app.powerbi.com/view?r=FAKE-2');
    expect(q('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe('bi-dash-tab-b');
  });

  it('con más de cinco tableros el selector es una lista desplegable accesible', () => {
    render(Array.from({ length: 6 }, (_, i) => biDashboardDto({ id: `d${i}`, name: `Tablero ${i}`, embed_url: `https://app.powerbi.com/view?r=FAKE-${i}` })));
    const select = q<HTMLSelectElement>('[data-testid="dashboard-select"]')!;

    expect(select.getAttribute('aria-label')).toBe('Tablero de Power BI');
    expect(select.options.length).toBe(6);
    select.value = 'd3';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(q<HTMLIFrameElement>('[data-testid="frame"]')!.getAttribute('src')).toBe('https://app.powerbi.com/view?r=FAKE-3');
  });
});
