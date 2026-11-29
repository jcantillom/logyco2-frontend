import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { buildUser } from '../../../testing/builders';
import { CurrentUser } from '../../domain/models/identity';
import { AuthRepository } from '../../domain/repositories/identity.repositories';
import { AppError } from '../errors/app-error';
import { CrossTabSession, SessionSignal } from './cross-tab-session';
import { SessionBootstrap } from './session-bootstrap';
import { SessionKeepAlive } from './session-keep-alive';
import { RefreshOutcome, SessionRefreshService } from './session-refresh.service';
import { REFRESH_HINT_KEY, SessionStore } from './session.store';

class FakeAuthRepository extends AuthRepository {
  login = jasmine.createSpy('login').and.returnValue(of(undefined) as Observable<void>);
  logout = jasmine.createSpy('logout').and.returnValue(of(undefined) as Observable<void>);
  getCurrentUser = jasmine.createSpy('me').and.callFake((): Observable<CurrentUser> => of(buildUser({ sessionRefreshable: true })));
}

describe('SessionBootstrap con renovación de sesión', () => {
  let repo: FakeAuthRepository;
  let refresh: jasmine.Spy;
  let remote: (signal: SessionSignal) => void;
  let session: SessionStore;
  let adopt: jasmine.Spy;

  beforeEach(() => {
    localStorage.removeItem(REFRESH_HINT_KEY);
    repo = new FakeAuthRepository();
    refresh = jasmine.createSpy('refresh').and.resolveTo('ok' as RefreshOutcome);
    adopt = jasmine.createSpy('adoptRemoteRefresh');
    const router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl'], { url: '/login' });
    router.navigate.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthRepository, useValue: repo },
        { provide: Router, useValue: router },
        { provide: SessionRefreshService, useValue: { refresh, markAdopted: () => undefined } },
        { provide: SessionKeepAlive, useValue: { start: () => undefined, adoptRemoteRefresh: adopt } },
      ],
    });
    spyOn(TestBed.inject(CrossTabSession), 'listen').and.callFake((handler) => (remote = handler));
    session = TestBed.inject(SessionStore);
  });

  afterEach(() => localStorage.removeItem(REFRESH_HINT_KEY));

  it('al arrancar con el token caducado pero refresh vigente (401 en /auth/me) renueva y restaura la sesión', async () => {
    localStorage.setItem(REFRESH_HINT_KEY, '1');
    repo.getCurrentUser.and.returnValues(throwError(() => new AppError('unauthenticated', 'INVALID_TOKEN', 401, 'x')), of(buildUser({ sessionRefreshable: true })));

    await TestBed.inject(SessionBootstrap).restore();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(repo.getCurrentUser).toHaveBeenCalledTimes(2);
    expect(session.isAuthenticated()).toBeTrue();
  });

  it('sin pista de sesión renovable (refresh deshabilitado o nunca hubo sesión) NO pide ninguna renovación', async () => {
    repo.getCurrentUser.and.returnValue(throwError(() => new AppError('unauthenticated', 'MISSING_TOKEN', 401, 'x')));

    await TestBed.inject(SessionBootstrap).restore();

    expect(refresh).not.toHaveBeenCalled();
    expect(repo.getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('una sesión cargada sin refresh no deja pista; con refresh la deja; al limpiar se borra', () => {
    session.setUser(buildUser({ sessionRefreshable: false }));
    expect(session.hadRefreshableSession()).toBeFalse();

    session.setUser(buildUser({ sessionRefreshable: true }));
    expect(session.hadRefreshableSession()).toBeTrue();
    expect(localStorage.getItem(REFRESH_HINT_KEY)).toBe('1');

    session.clear();
    expect(session.hadRefreshableSession()).toBeFalse();
  });

  it('un fallo transitorio al renovar al arrancar conserva la pista para el próximo intento', async () => {
    localStorage.setItem(REFRESH_HINT_KEY, '1');
    refresh.and.resolveTo('transient');
    repo.getCurrentUser.and.returnValue(throwError(() => new AppError('unauthenticated', 'INVALID_TOKEN', 401, 'x')));

    await TestBed.inject(SessionBootstrap).restore();

    expect(session.hadRefreshableSession()).toBeTrue();
  });

  it('si la renovación no es posible queda sin sesión y no vuelve a pedir /auth/me', async () => {
    localStorage.setItem(REFRESH_HINT_KEY, '1');
    refresh.and.resolveTo('invalid');
    repo.getCurrentUser.and.returnValue(throwError(() => new AppError('unauthenticated', 'MISSING_TOKEN', 401, 'x')));

    await TestBed.inject(SessionBootstrap).restore();

    expect(repo.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(session.hasIdentity()).toBeFalse();
  });

  it('un error que no es 401 no intenta renovar', async () => {
    localStorage.setItem(REFRESH_HINT_KEY, '1');
    repo.getCurrentUser.and.returnValue(throwError(() => new AppError('server', 'HTTP_502', 502, 'x')));

    await TestBed.inject(SessionBootstrap).restore();

    expect(refresh).not.toHaveBeenCalled();
  });

  it('otra pestaña renovó: esta adopta el resultado y relee /auth/me (nueva caducidad)', async () => {
    await TestBed.inject(SessionBootstrap).restore();
    repo.getCurrentUser.calls.reset();

    remote('refreshed');

    expect(adopt).toHaveBeenCalledTimes(1);
    expect(repo.getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('una señal de renovación sin sesión en esta pestaña se ignora', () => {
    TestBed.inject(SessionBootstrap).restore().catch(() => undefined);
    repo.getCurrentUser.calls.reset();
    session.clear();

    remote('refreshed');

    expect(adopt).not.toHaveBeenCalled();
    expect(repo.getCurrentUser).not.toHaveBeenCalled();
  });
});
