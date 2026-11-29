import { TestBed } from '@angular/core/testing';
import { Observable, map, of, throwError, timer } from 'rxjs';
import { buildUser } from '../../../testing/builders';
import { RefreshedSession } from '../../domain/models/identity';
import { SessionRefreshRepository } from '../../domain/repositories/session-refresh.repository';
import { AppError } from '../errors/app-error';
import { Router } from '@angular/router';
import { AuthRepository } from '../../domain/repositories/identity.repositories';
import { CrossTabSession } from './cross-tab-session';
import { SessionRefreshService } from './session-refresh.service';
import { SessionStore } from './session.store';

class FakeRefreshRepository extends SessionRefreshRepository {
  refresh = jasmine.createSpy('refresh').and.callFake((): Observable<RefreshedSession> => of({ expiresAt: '2030-01-01T10:00:00Z' }));
}

describe('SessionRefreshService', () => {
  let repo: FakeRefreshRepository;
  let publish: jasmine.Spy;
  let session: SessionStore;
  let logout: jasmine.Spy;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    repo = new FakeRefreshRepository();
    publish = jasmine.createSpy('publish');
    logout = jasmine.createSpy('logout').and.returnValue(of(undefined));
    router = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: '/panel' });
    router.navigate.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: SessionRefreshRepository, useValue: repo },
        { provide: AuthRepository, useValue: { logout } },
        { provide: Router, useValue: router },
        { provide: CrossTabSession, useValue: { publish, listen: () => undefined } },
      ],
    });
    session = TestBed.inject(SessionStore);
    session.setUser(buildUser({ sessionExpiresAt: '2030-01-01T09:00:00Z', sessionRefreshable: true }));
  });

  it('una renovación correcta actualiza la caducidad y avisa a las demás pestañas', async () => {
    expect(await TestBed.inject(SessionRefreshService).refresh()).toBe('ok');

    expect(session.expiresAt()?.toISOString()).toBe('2030-01-01T10:00:00.000Z');
    expect(session.user()?.fullName).toBe('Ana Prueba');
    expect(publish).toHaveBeenCalledOnceWith('refreshed');
  });

  it('las llamadas simultáneas comparten UN solo vuelo (un refresh token que rota no se gasta dos veces)', async () => {
    repo.refresh.and.returnValue(timer(30).pipe(map(() => ({ expiresAt: '2030-01-01T10:00:00Z' }))));
    const service = TestBed.inject(SessionRefreshService);

    const calls = [service.refresh(), service.refresh(), service.refresh()];

    expect(await Promise.all(calls)).toEqual(['ok', 'ok', 'ok']);
    expect(repo.refresh).toHaveBeenCalledTimes(1);
  });

  it('terminado el vuelo, la siguiente renovación vuelve a llamar al backend', async () => {
    const service = TestBed.inject(SessionRefreshService);

    await service.refresh();
    await service.refresh();

    expect(repo.refresh).toHaveBeenCalledTimes(2);
  });

  it('401 del backend: la sesión no es renovable (invalid) y no se avisa a otras pestañas', async () => {
    repo.refresh.and.returnValue(throwError(() => new AppError('unauthenticated', 'SESSION_REFRESH_INVALID', 401, 'x')));

    expect(await TestBed.inject(SessionRefreshService).refresh()).toBe('invalid');
    expect(publish).not.toHaveBeenCalled();
  });

  for (const status of [0, 403, 502, 503]) {
    it(`error ${status}: es transitorio y la caducidad no cambia`, async () => {
      repo.refresh.and.returnValue(throwError(() => new AppError('server', 'AUTH_PROVIDER_ERROR', status, 'x')));

      expect(await TestBed.inject(SessionRefreshService).refresh()).toBe('transient');
      expect(session.expiresAt()?.toISOString()).toBe('2030-01-01T09:00:00.000Z');
    });
  }

  it('si otra pestaña acaba de renovar, se adopta su resultado sin llamar al backend', async () => {
    const service = TestBed.inject(SessionRefreshService);

    service.markAdopted();

    expect(await service.refresh()).toBe('ok');
    expect(repo.refresh).not.toHaveBeenCalled();
  });

  it('expireSession: aviso de sesión expirada, señal a otras pestañas y logout al backend para borrar las cookies', () => {
    TestBed.inject(SessionRefreshService).expireSession();

    expect(session.isAuthenticated()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'expired', returnUrl: '/panel' } });
    expect(publish).toHaveBeenCalledOnceWith('logout');
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('expireSession: un fallo del logout se ignora y no se reintenta', () => {
    logout.and.returnValue(throwError(() => new AppError('server', 'HTTP_502', 502, 'x')));

    expect(() => TestBed.inject(SessionRefreshService).expireSession()).not.toThrow();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('sin implementación del repositorio, la renovación no es posible', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: CrossTabSession, useValue: { publish, listen: () => undefined } }] });

    expect(await TestBed.inject(SessionRefreshService).refresh()).toBe('invalid');
  });
});
