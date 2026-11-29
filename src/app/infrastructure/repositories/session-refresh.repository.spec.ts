import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config';
import { HttpSessionRefreshRepository } from './http-identity.repositories';
import { toCurrentUser } from '../mappers/identity.mappers';

describe('HttpSessionRefreshRepository', () => {
  it('pide POST /auth/refresh sin cuerpo (el refresh token va en su cookie) y entrega solo la nueva caducidad', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: 'http://api.test', apiPrefix: '/api/v1' } },
        HttpSessionRefreshRepository,
      ],
    });
    const result = firstValueFrom(TestBed.inject(HttpSessionRefreshRepository).refresh());

    const request = TestBed.inject(HttpTestingController).expectOne('http://api.test/api/v1/auth/refresh');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    request.flush({ data: { session_expires_at: '2030-01-01T10:00:00Z' }, meta: {} });

    expect(await result).toEqual({ expiresAt: '2030-01-01T10:00:00Z' });
  });

  it('/auth/me informa si la sesión es renovable (ausente = no)', () => {
    const base = { id: 'u1', full_name: 'Ana', email: 'a@b.c', is_active: true, global_roles: [], memberships: [] };

    expect(toCurrentUser({ ...base, session_refreshable: true }).sessionRefreshable).toBeTrue();
    expect(toCurrentUser({ ...base, session_refreshable: false }).sessionRefreshable).toBeFalse();
    expect(toCurrentUser(base).sessionRefreshable).toBeFalse();
  });
});
