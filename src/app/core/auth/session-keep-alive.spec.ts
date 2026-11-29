import { TestBed, fakeAsync, discardPeriodicTasks, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { buildUser } from '../../../testing/builders';
import { CrossTabSession } from './cross-tab-session';
import { SESSION_REFRESH_POLICY } from './session-refresh.policy';
import { RefreshOutcome, SessionRefreshService } from './session-refresh.service';
import { SessionKeepAlive } from './session-keep-alive';
import { SessionStore } from './session.store';

const LIFETIME_MS = 1_000_000;

describe('SessionKeepAlive', () => {
  let refresh: jasmine.Spy;
  let expireSession: jasmine.Spy;
  let publish: jasmine.Spy;
  let router: jasmine.SpyObj<Router>;
  let session: SessionStore;

  function login(options: { refreshable?: boolean; lifetimeMs?: number } = {}): void {
    session.setUser(
      buildUser({ sessionExpiresAt: new Date(Date.now() + (options.lifetimeMs ?? LIFETIME_MS)).toISOString(), sessionRefreshable: options.refreshable ?? true }),
    );
    TestBed.tick();
  }

  function activity(): void {
    document.dispatchEvent(new Event('pointerdown'));
  }

  /** Cada renovación correcta entrega una caducidad nueva, como hace el backend. */
  function renewWith(outcome: RefreshOutcome, lifetimeMs = LIFETIME_MS): void {
    refresh.and.callFake(async () => {
      if (outcome === 'ok') session.updateSessionExpiry(new Date(Date.now() + lifetimeMs).toISOString());
      return outcome;
    });
  }

  beforeEach(() => {
    refresh = jasmine.createSpy('refresh');
    publish = jasmine.createSpy('publish');
    expireSession = jasmine.createSpy('expireSession');
    router = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: '/panel' });
    router.navigate.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: SessionRefreshService, useValue: { refresh, expireSession, markAdopted: () => undefined } },
        { provide: CrossTabSession, useValue: { publish, listen: () => undefined } },
        { provide: Router, useValue: router },
      ],
    });
    session = TestBed.inject(SessionStore);
    renewWith('ok');
  });

  afterEach(() => TestBed.inject(SessionKeepAlive).stop());

  it('renueva al consumirse la fracción configurada de la vida restante', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login();

    tick(LIFETIME_MS * SESSION_REFRESH_POLICY.refreshAtFraction - 1);
    expect(refresh).not.toHaveBeenCalled();

    tick(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('tras renovar reprograma desde la nueva caducidad (la sesión se sostiene sin intervención)', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login();

    tick(LIFETIME_MS * 0.75 + 1);
    TestBed.tick();
    expect(refresh).toHaveBeenCalledTimes(1);

    activity(); // actividad nueva desde la última renovación
    tick(1_100); // pasa el limitador de eventos
    tick(LIFETIME_MS * 0.75 + 1);
    expect(refresh).toHaveBeenCalledTimes(2);
    discardPeriodicTasks();
  }));

  it('nunca renueva más tarde que el margen mínimo antes de caducar', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login({ lifetimeMs: 70_000 }); // 75 % = 52,5 s pero el margen deja 10 s

    tick(10_001);
    expect(refresh).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('con vida casi agotada respeta la espera mínima (sin bucle)', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login({ lifetimeMs: 1_000 });

    tick(SESSION_REFRESH_POLICY.minDelayMs - 1);
    expect(refresh).not.toHaveBeenCalled();
    tick(2);
    expect(refresh).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('una sesión no renovable no programa nada', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login({ refreshable: false });

    tick(LIFETIME_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  }));

  it('sin actividad desde la última renovación NO renueva; la próxima interacción lo hace de inmediato', fakeAsync(() => {
    const keepAlive = TestBed.inject(SessionKeepAlive);
    keepAlive.start();
    login();
    tick(LIFETIME_MS * 0.75 + 1); // primera renovación (la persona acaba de iniciar sesión: activa)
    TestBed.tick();
    expect(refresh).toHaveBeenCalledTimes(1);

    tick(LIFETIME_MS * 0.75 + 1); // vence de nuevo sin que nadie toque la pantalla
    expect(refresh).toHaveBeenCalledTimes(1);

    activity();
    expect(refresh).toHaveBeenCalledTimes(2);
    discardPeriodicTasks();
  }));

  it('un fallo transitorio reintenta con espera creciente y NO cierra la sesión', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login();
    renewWith('transient');

    tick(LIFETIME_MS * 0.75 + 1);
    expect(refresh).toHaveBeenCalledTimes(1);

    const [first, second, third, fourth] = SESSION_REFRESH_POLICY.retryDelaysMs;
    tick(first);
    expect(refresh).toHaveBeenCalledTimes(2);
    tick(second);
    expect(refresh).toHaveBeenCalledTimes(3);
    tick(third);
    tick(fourth);
    tick(fourth); // la última espera se repite
    expect(refresh).toHaveBeenCalledTimes(6);

    expect(session.isAuthenticated()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
    renewWith('ok');
    tick(fourth);
    discardPeriodicTasks();
  }));

  it('refresh inválido (401): termina la sesión (aviso, otras pestañas y logout lo hace expireSession)', fakeAsync(() => {
    TestBed.inject(SessionKeepAlive).start();
    login();
    renewWith('invalid');

    tick(LIFETIME_MS * 0.75 + 1);

    expect(expireSession).toHaveBeenCalledTimes(1);
  }));

  it('al adoptar la renovación de otra pestaña no renueva por su cuenta hasta nueva actividad', fakeAsync(() => {
    const keepAlive = TestBed.inject(SessionKeepAlive);
    keepAlive.start();
    login();
    keepAlive.adoptRemoteRefresh();
    session.updateSessionExpiry(new Date(Date.now() + LIFETIME_MS).toISOString());
    TestBed.tick();

    tick(LIFETIME_MS * 0.75 + 1);

    expect(refresh).not.toHaveBeenCalled();
  }));
});
