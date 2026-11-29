import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AppError } from '../errors/app-error';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthFacade } from './auth.facade';
import { CrossTabSession, SessionSignal } from './cross-tab-session';
import { LandingPolicy } from './landing-policy';
import { SessionKeepAlive } from './session-keep-alive';
import { SessionRefreshService } from './session-refresh.service';
import { SessionStore } from './session.store';

/** Si el backend no responde, se arranca sin sesión en lugar de bloquear la aplicación. */
export const RESTORE_TIMEOUT_MS = 5000;

/**
 * Restaura la sesión al arrancar y la mantiene sincronizada entre pestañas.
 *
 * La sesión es una cookie HttpOnly que el navegador envía sola: aquí no se lee ningún token, se
 * pregunta al backend quién es (`GET /auth/me`). Como se ejecuta como inicializador de la
 * aplicación, las rutas no se evalúan hasta que termina: los guards ven la sesión ya resuelta y no
 * hay destello del login. Un 401, un error o un tiempo agotado equivalen a «sin sesión».
 */
@Injectable({ providedIn: 'root' })
export class SessionBootstrap {
  private readonly auth = inject(AuthFacade);
  private readonly session = inject(SessionStore);
  private readonly crossTab = inject(CrossTabSession);
  private readonly router = inject(Router);
  private readonly landing = inject(LandingPolicy);
  private readonly keepAlive = inject(SessionKeepAlive);
  private readonly refresher = inject(SessionRefreshService);

  /** Nunca lanza: en caso de duda la persona queda sin sesión y el guard la lleva a `/login`. */
  async restore(): Promise<void> {
    this.crossTab.listen((signal) => this.onRemoteSignal(signal));
    this.keepAlive.start();
    // Se lee ANTES de pedir `/auth/me`: un 401 sin sesión limpia el estado (y la pista).
    const mayRefresh = this.session.hadRefreshableSession();

    try {
      await firstValueFrom(this.auth.refreshUser().pipe(timeout(RESTORE_TIMEOUT_MS)));
    } catch (error: unknown) {
      // 401: el token caducó pero quizá la sesión sea renovable (cookie de refresh vigente): se intenta una vez.
      // Solo si la última sesión era renovable: con el refresh deshabilitado no hay ninguna petición de más.
      if (error instanceof AppError && error.status === 401 && mayRefresh) {
        const outcome = await this.refresher.refresh();
        if (outcome === 'ok') await this.reload();
        else if (outcome === 'transient') this.session.rememberRefreshable();
      }
      // Si no, `AuthFacade` ya dejó el estado coherente (sin sesión, o identidad pendiente de invitación).
    }
  }

  private async reload(): Promise<void> {
    try {
      await firstValueFrom(this.auth.refreshUser().pipe(timeout(RESTORE_TIMEOUT_MS)));
    } catch {
      // Sin sesión: el guard lleva a `/login`.
    }
  }

  private onRemoteSignal(signal: SessionSignal): void {
    if (signal === 'refreshed') {
      // Otra pestaña renovó: las cookies ya son nuevas; se relee `/auth/me` para adoptar la nueva caducidad.
      if (!this.session.isAuthenticated()) return;
      this.keepAlive.adoptRemoteRefresh();
      this.auth.refreshUser().subscribe({ error: () => undefined });
      return;
    }

    if (signal === 'logout') {
      if (this.session.hasIdentity()) this.auth.applyRemoteLogout();
      return;
    }

    if (this.session.isAuthenticated()) return;

    this.auth.refreshUser().subscribe({
      next: () => {
        if (this.router.url.startsWith('/login')) void this.router.navigateByUrl(this.landing.home());
      },
      error: () => undefined,
    });
  }
}
