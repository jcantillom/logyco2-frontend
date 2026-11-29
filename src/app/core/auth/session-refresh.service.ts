import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthRepository } from '../../domain/repositories/identity.repositories';
import { SessionRefreshRepository } from '../../domain/repositories/session-refresh.repository';
import { toAppError } from '../errors/http-error-mapper';
import { CrossTabSession } from './cross-tab-session';
import { SessionExpiryHandler } from './session-expiry.handler';
import { SESSION_REFRESH_POLICY } from './session-refresh.policy';
import { SessionStore } from './session.store';

/**
 * `ok`: la sesión quedó renovada (por esta pestaña o por otra).
 * `invalid`: el backend no puede renovarla (401): hay que iniciar sesión.
 * `transient`: falló el proveedor o la red: la sesión sigue, se reintenta.
 */
export type RefreshOutcome = 'ok' | 'invalid' | 'transient';

/**
 * Renueva la sesión de forma coordinada:
 * - un solo vuelo por pestaña: las llamadas concurrentes (proactiva + varias peticiones con 401) comparten el resultado;
 * - una sola pestaña a la vez (Web Locks); las demás adoptan su resultado (señal `refreshed`) en vez de repetirlo;
 * - el backend además deduplica por sesión, así que un navegador sin Web Locks tampoco gasta dos veces el refresh token.
 *
 * La implementación HTTP es opcional en la inyección: sin ella (pruebas que no la proveen) toda renovación es `invalid`.
 */
@Injectable({ providedIn: 'root' })
export class SessionRefreshService {
  private readonly repository = inject(SessionRefreshRepository, { optional: true });
  private readonly session = inject(SessionStore);
  private readonly crossTab = inject(CrossTabSession);
  private readonly expiry = inject(SessionExpiryHandler);
  private readonly auth = inject(AuthRepository, { optional: true });

  private inflight: Promise<RefreshOutcome> | null = null;
  private adoptedAt = Number.NEGATIVE_INFINITY;

  /** Otra pestaña renovó la sesión hace un instante: este navegador ya tiene las cookies nuevas. */
  markAdopted(): void {
    this.adoptedAt = Date.now();
  }

  /**
   * Fin de la sesión por un refresh `invalid`: aviso de sesión expirada, a las demás pestañas y, en el mejor
   * esfuerzo, `POST /auth/logout` para que el navegador borre las cookies de acceso y de refresh ya inútiles.
   * El fallo del logout se ignora y nunca se reintenta (sin bucles).
   */
  expireSession(): void {
    this.expiry.handle();
    this.crossTab.publish('logout');
    this.auth?.logout().subscribe({ error: () => undefined });
  }

  refresh(): Promise<RefreshOutcome> {
    this.inflight ??= this.runExclusive().finally(() => (this.inflight = null));
    return this.inflight;
  }

  private async runExclusive(): Promise<RefreshOutcome> {
    const run = (): Promise<RefreshOutcome> => this.attempt();
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;

    return locks ? await locks.request(SESSION_REFRESH_POLICY.lockName, run) : run();
  }

  private async attempt(): Promise<RefreshOutcome> {
    if (!this.repository) return 'invalid';

    // Mientras esperaba el cerrojo, otra pestaña pudo renovar: las cookies ya son nuevas.
    if (Date.now() - this.adoptedAt < SESSION_REFRESH_POLICY.adoptWindowMs) return 'ok';

    try {
      const renewed = await firstValueFrom(this.repository.refresh());
      this.session.updateSessionExpiry(renewed.expiresAt);
      this.crossTab.publish('refreshed');
      return 'ok';
    } catch (error: unknown) {
      return toAppError(error).status === 401 ? 'invalid' : 'transient';
    }
  }
}
