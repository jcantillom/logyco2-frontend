import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, frequentRoutesDto, manualOptionsDto, manualTemplateDto, manualVehicleDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { TripLogbookComponent } from './trip-logbook.component';
import { todayIso } from './trip-logbook.view';

const TRIP = '3f2c8a52-7d1e-4b8e-9a43-0a5c9b6d1e21';

/** `/operaciones/registrar?from=<id>&mode=duplicate|return` (migrado de «Duplicar» y «Viaje de regreso» del diálogo). */
describe('TripLogbookComponent: «Duplicar» y «Viaje de regreso»', () => {
  let fixture: ComponentFixture<TripLogbookComponent>;
  let http: HttpTestingController;
  let router: Router;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const templateUrl = (r: { url: string }): boolean => r.url === MANUAL_URLS.template(TRIP);
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    http.match((r) => r.url === MANUAL_URLS.preview || r.url === MANUAL_URLS.vehicles || r.url === MANUAL_URLS.recentPlaces || r.url === MANUAL_URLS.places || r.url === MANUAL_URLS.routes || r.url === MANUAL_URLS.batchPreview).forEach((request) => !request.cancelled && request.flush({ data: tripPreviewDto(), meta: {} }));
  };

  function init(params: Record<string, string>): void {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [TripLogbookComponent],
      providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } }],
    });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(TripLogbookComponent);
    fixture.detectChanges();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
    http.match((r) => r.url === MANUAL_URLS.routes).forEach((request) => request.flush({ data: frequentRoutesDto([]), meta: {} }));
    fixture.detectChanges();
  }

  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  it('?from=<id>&mode=duplicate pide la estructura, muestra «Cargando…» y llena el formulario con lo copiado y sin valores de energía; la fecha es hoy y el foco va al vehículo', fakeAsync(() => {
    init({ from: TRIP, mode: 'duplicate' });

    expect(text('[data-testid="tpl-loading"]')).toBe('Cargando el viaje original…');
    expect(q('[data-testid="logbook-form"]')).toBeNull();
    const template = http.expectOne(templateUrl);

    expect(template.request.params.get('mode')).toBe('duplicate');
    template.flush({ data: manualTemplateDto({ source_trip_id: TRIP }), meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.params.get('q') === 'ABC123').flush({ data: [manualVehicleDto()], meta: {} });
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(q('[data-testid="tpl-loading"]')).toBeNull();
    expect(text('[data-testid="lb-banner"]')).toBe('Copiado del viaje M-000123');
    expect(q<HTMLInputElement>('#lb-vehicle')!.value).toBe('ABC123');
    expect(q<HTMLInputElement>('#lb-origin')!.value).toBe('Medellín, Antioquia');
    expect(q<HTMLInputElement>('#lb-destination')!.value).toBe('Bogotá D.C., Bogotá D.C.');
    expect(q<HTMLInputElement>('#lb-date')!.value).toBe(todayIso());
    expect(q<HTMLInputElement>('#lb-value')!.value).toBe('');
    expect(document.activeElement).toBe(q('#lb-vehicle'));
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { from: null, mode: null }, replaceUrl: true }));
    flush();
  }));

  it('mode=return avisa «Viaje de regreso de …»; un vehículo ya no registrado se avisa y se elige de nuevo', fakeAsync(() => {
    init({ from: TRIP, mode: 'return' });
    const template = http.expectOne(templateUrl);

    expect(template.request.params.get('mode')).toBe('return');
    template.flush({ data: manualTemplateDto({ mode: 'return', plate_registered: false }), meta: {} });
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(text('[data-testid="lb-banner"]')).toBe('Viaje de regreso de M-000123');
    expect(text('[data-testid="lb-notice"]')).toContain('El vehículo ABC123 ya no está registrado');
    expect(q<HTMLInputElement>('#lb-vehicle')!.value).toBe('');
    flush();
  }));

  it('si el servidor no entrega la estructura, lo dice y deja el formulario en blanco para registrar normal', fakeAsync(() => {
    init({ from: TRIP, mode: 'duplicate' });
    http.expectOne(templateUrl).flush({ error: { code: 'TRIP_NOT_FOUND' } }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(q('[data-testid="tpl-error"]')!.getAttribute('role')).toBe('alert');
    expect(text('[data-testid="tpl-error"]').length).toBeGreaterThan(0);
    expect(q('[data-testid="logbook-form"]')).not.toBeNull();
    expect(q('[data-testid="lb-banner"]')).toBeNull();
    expect(q<HTMLInputElement>('#lb-vehicle')!.value).toBe('');
    flush();
  }));

  it('una dirección con id que no es un UUID o con otro modo no pide nada y se limpia', fakeAsync(() => {
    init({ from: 'no-es-uuid', mode: 'duplicate' });

    http.expectNone((r) => r.url.includes('/template'));
    expect(q('[data-testid="logbook-form"]')).not.toBeNull();
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { from: null, mode: null } }));
    flush();
  }));

  it('sin parámetros no pide nada ni toca la dirección', fakeAsync(() => {
    init({});

    http.expectNone((r) => r.url.includes('/template'));
    expect(router.navigate).not.toHaveBeenCalled();
    flush();
  }));
});
