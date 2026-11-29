import { DOCUMENT } from '@angular/common';
import { Injectable, NgZone, effect, inject } from '@angular/core';
import { SESSION_REFRESH_POLICY } from './session-refresh.policy';
import { SessionRefreshService } from './session-refresh.service';
import { SessionStore } from './session.store';

/**
 * Mantiene viva la sesión mientras la persona la usa.
 *
 * Con sesión renovable programa una renovación cuando se consumió `refreshAtFraction` de la vida restante del
 * token. Es consciente de la actividad: si desde la última renovación no hubo actividad, NO renueva (una pestaña
 * olvidada no sostiene la sesión) y espera a la próxima interacción para hacerlo de inmediato. Un fallo transitorio
 * del proveedor se reintenta con espera creciente SIN cerrar la sesión; un 401 sí la cierra con el aviso de sesión
 * expirada. Las renovaciones de otras pestañas se adoptan (ver `SessionBootstrap`).
 */
@Injectable({ providedIn: 'root' })
export class SessionKeepAlive {
  private readonly session = inject(SessionStore);
  private readonly refresher = inject(SessionRefreshService);
  private readonly zone = inject(NgZone);
  private readonly document = inject(DOCUMENT);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private started = false;
  private active = true;
  private overdue = false;
  private lastActivityAt = 0;
  private retryAttempt = 0;

  constructor() {
    effect(() => {
      // Reprograma ante cualquier cambio de la caducidad o de si la sesión es renovable.
      const expiresAt = this.session.expiresAt();
      const refreshable = this.session.refreshable();
      this.schedule(refreshable ? expiresAt : null);
    });
  }

  /** Empieza a escuchar la actividad de la persona (idempotente). */
  start(): void {
    if (this.started) return;
    this.started = true;

    this.zone.runOutsideAngular(() => {
      for (const name of SESSION_REFRESH_POLICY.activityEvents) {
        this.document.addEventListener(name, () => this.onActivity(), { passive: true, capture: true });
      }
      this.document.addEventListener('visibilitychange', () => {
        if (this.document.visibilityState === 'visible') this.onActivity();
      });
    });
  }

  /** Otra pestaña renovó: se vuelve a empezar desde la nueva caducidad (que llega con `/auth/me`). */
  adoptRemoteRefresh(): void {
    this.refresher.markAdopted();
    this.active = false;
    this.overdue = false;
    this.retryAttempt = 0;
  }

  /** Para pruebas: detiene el temporizador. */
  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private onActivity(): void {
    const now = Date.now();
    if (now - this.lastActivityAt < SESSION_REFRESH_POLICY.activityThrottleMs) return;
    this.lastActivityAt = now;
    this.active = true;

    // Había una renovación vencida esperando actividad: se hace ya.
    if (this.overdue && this.session.refreshable()) {
      this.overdue = false;
      this.zone.run(() => void this.attempt());
    }
  }

  private schedule(expiresAt: Date | null): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.overdue = false;
    this.retryAttempt = 0;

    if (!expiresAt) return;

    const remaining = expiresAt.getTime() - Date.now();
    const target = remaining * SESSION_REFRESH_POLICY.refreshAtFraction;
    const latest = remaining - SESSION_REFRESH_POLICY.minLeadMs;
    const delay = Math.max(SESSION_REFRESH_POLICY.minDelayMs, Math.min(target, latest));

    this.timer = setTimeout(() => this.onDue(), delay);
  }

  private onDue(): void {
    if (!this.session.refreshable()) return;

    if (!this.active) {
      this.overdue = true;
      return;
    }

    void this.attempt();
  }

  private async attempt(): Promise<void> {
    const outcome = await this.refresher.refresh();

    if (outcome === 'ok') {
      // La nueva caducidad reprograma sola (efecto); hasta la próxima renovación hace falta actividad nueva.
      this.active = false;
      return;
    }

    if (outcome === 'invalid') {
      this.refresher.expireSession();
      return;
    }

    // Transitorio: la sesión sigue; se reintenta con espera creciente (la última se repite).
    const delays = SESSION_REFRESH_POLICY.retryDelaysMs;
    const delay = delays[Math.min(this.retryAttempt, delays.length - 1)];
    this.retryAttempt += 1;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.attempt(), delay);
  }
}
