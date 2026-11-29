import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { buildUser } from '../../../testing/builders';
import { CrossTabSession } from '../auth/cross-tab-session';
import { SessionExpiryHandler } from '../auth/session-expiry.handler';
import { RefreshOutcome, SessionRefreshService } from '../auth/session-refresh.service';
import { SessionStore } from '../auth/session.store';
import { AppError } from '../errors/app-error';
import { APP_CONFIG } from '../config/app-config';
import { authInterceptor } from './auth.interceptor';
import { errorInterceptor } from './error.interceptor';

const API = 'http://api.test/api/v1';

/** Un 401 con una sesión renovable intenta renovar UNA vez y reintenta; solo un refresh inválido cierra la sesión. */
describe('errorInterceptor con sesión renovable', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let session: SessionStore;
  let router: jasmine.SpyObj<Router>;
  let publish: jasmine.Spy;
  let refresh: jasmine.Spy;
  let expireSession: jasmine.Spy;
  let outcome: RefreshOutcome;

  beforeEach(() => {
    outcome = 'ok';
    refresh = jasmine.createSpy('refresh').and.callFake(() => Promise.resolve(outcome));
    publish = jasmine.createSpy('publish');
    expireSession = jasmine.createSpy('expireSession').and.callFake(() => {
      // Como el servicio real: aviso de sesión expirada y señal a las demás pestañas.
      TestBed.inject(SessionExpiryHandler).handle();
      publish('logout');
    });
    router = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: '/usuarios' });
    router.navigate.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: 'http://api.test', apiPrefix: '/api/v1' } },
        { provide: Router, useValue: router },
        { provide: SessionRefreshService, useValue: { refresh, expireSession } },
        { provide: CrossTabSession, useValue: { publish, listen: () => undefined } },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionStore);
    session.setUser(buildUser({ sessionRefreshable: true }));
  });

  afterEach(() => controller.verify());

  const unauthorized = (): { status: number; statusText: string } => ({ status: 401, statusText: 'Unauthorized' });
  const flushMicrotasks = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

  it('renueva y reintenta la petición una vez; el llamante recibe la respuesta del reintento', async () => {
    let result: unknown;
    http.get(`${API}/trips`).subscribe((value) => (result = value));

    controller.expectOne(`${API}/trips`).flush({ error: { code: 'INVALID_TOKEN' } }, unauthorized());
    await flushMicrotasks();
    controller.expectOne(`${API}/trips`).flush({ ok: true });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true });
    expect(session.isAuthenticated()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('un reintento que se repite como 401 sí cierra la sesión (no hay un segundo intento)', async () => {
    let error: unknown;
    http.get(`${API}/trips`).subscribe({ error: (e: unknown) => (error = e) });

    controller.expectOne(`${API}/trips`).flush({}, unauthorized());
    await flushMicrotasks();
    controller.expectOne(`${API}/trips`).flush({}, unauthorized());

    expect(refresh).toHaveBeenCalledTimes(1);
    expect((error as AppError).status).toBe(401);
    expect(expireSession).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('logout');
    expect(session.isAuthenticated()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'expired', returnUrl: '/usuarios' } });
  });

  it('refresh inválido: cierra la sesión con el aviso de expirada y avisa a las demás pestañas', async () => {
    outcome = 'invalid';
    let error: unknown;
    http.get(`${API}/trips`).subscribe({ error: (e: unknown) => (error = e) });

    controller.expectOne(`${API}/trips`).flush({}, unauthorized());
    await flushMicrotasks();

    expect((error as AppError).status).toBe(401);
    expect(session.isAuthenticated()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'expired', returnUrl: '/usuarios' } });
    expect(expireSession).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('logout');
  });

  it('fallo transitorio del proveedor: la sesión SIGUE y no se redirige al login', async () => {
    outcome = 'transient';
    let error: unknown;
    http.get(`${API}/trips`).subscribe({ error: (e: unknown) => (error = e) });

    controller.expectOne(`${API}/trips`).flush({}, unauthorized());
    await flushMicrotasks();

    expect((error as AppError).status).toBe(401);
    expect(session.isAuthenticated()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(expireSession).not.toHaveBeenCalled();
  });

  it('varias peticiones con 401 piden la renovación y cada una se reintenta', async () => {
    const results: unknown[] = [];
    http.get(`${API}/a`).subscribe((v) => results.push(v));
    http.get(`${API}/b`).subscribe((v) => results.push(v));

    controller.expectOne(`${API}/a`).flush({}, unauthorized());
    controller.expectOne(`${API}/b`).flush({}, unauthorized());
    await flushMicrotasks();
    controller.expectOne(`${API}/a`).flush('a');
    controller.expectOne(`${API}/b`).flush('b');

    expect(results.sort()).toEqual(['a', 'b']);
    expect(refresh).toHaveBeenCalledTimes(2); // el servicio las unifica en un solo vuelo (ver su prueba)
  });

  it('las rutas de autenticación nunca disparan una renovación', async () => {
    for (const path of ['/auth/me', '/auth/login', '/auth/logout']) {
      http.get(`${API}${path}`).subscribe({ error: () => undefined });
      controller.expectOne(`${API}${path}`).flush({}, unauthorized());
    }
    await flushMicrotasks();

    expect(refresh).not.toHaveBeenCalled();
  });

  it('el 401 de la propia renovación no cierra la sesión por su cuenta (decide quien la pidió)', () => {
    http.post(`${API}/auth/refresh`, null).subscribe({ error: () => undefined });
    controller.expectOne(`${API}/auth/refresh`).flush({}, unauthorized());

    expect(session.isAuthenticated()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('sesión NO renovable: conserva el comportamiento anterior (401 cierra la sesión sin renovar)', () => {
    session.setUser(buildUser({ sessionRefreshable: false }));

    http.get(`${API}/trips`).subscribe({ error: () => undefined });
    controller.expectOne(`${API}/trips`).flush({}, unauthorized());

    expect(refresh).not.toHaveBeenCalled();
    expect(session.isAuthenticated()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'expired', returnUrl: '/usuarios' } });
  });

  it('un error distinto de 401 no renueva', () => {
    http.get(`${API}/trips`).subscribe({ error: (e: unknown) => e instanceof HttpErrorResponse });
    controller.expectOne(`${API}/trips`).flush({}, { status: 500, statusText: 'Error' });

    expect(refresh).not.toHaveBeenCalled();
    expect(session.isAuthenticated()).toBeTrue();
  });
});
