import { Injectable, computed, signal } from '@angular/core';
import { CurrentUser } from '../../domain/models/identity';

/** Pista NO sensible (solo «1») de que esta sesión es renovable: permite decidir, al arrancar en frío, si vale la pena intentar renovar. */
export const REFRESH_HINT_KEY = 'logyco2.session.refreshable';

/**
 * Estado de sesión en memoria. NO contiene el token.
 *
 * La credencial vive en una cookie HttpOnly que el backend fija y el navegador envía solo: el
 * JavaScript de la aplicación nunca la lee, así que un XSS no puede robarla y la sesión sobrevive a
 * recargas y pestañas nuevas (se restaura al arrancar con `SessionBootstrap`). Aquí solo se guarda
 * quién es la persona (`user`) y si hay una identidad corporativa válida, aunque todavía no tenga
 * usuario local (flujo de invitación). Nada de esto se persiste en el navegador.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly identityState = signal(false);
  private readonly userState = signal<CurrentUser | null>(null);

  readonly user = this.userState.asReadonly();
  /** Hay una identidad corporativa válida (con o sin usuario local). */
  readonly hasIdentity = computed(() => this.identityState() || this.userState() !== null);
  readonly isAuthenticated = computed(() => this.userState() !== null);
  /** Instante en que caduca la sesión (el `exp` del token), o `null` si no se conoce. */
  readonly expiresAt = computed(() => {
    const value = this.userState()?.sessionExpiresAt;
    return value ? new Date(value) : null;
  });

  private writeHint(on: boolean): void {
    try {
      if (on) localStorage.setItem(REFRESH_HINT_KEY, '1');
      else localStorage.removeItem(REFRESH_HINT_KEY);
    } catch {
      // Sin almacenamiento: al arrancar no se intentará renovar (el 401 lleva al login).
    }
  }

  /** El backend puede renovar la sesión: hay que mantenerla viva mientras la persona la use. */
  readonly refreshable = computed(() => this.userState()?.sessionRefreshable === true);

  /** Una renovación correcta informa la nueva caducidad (el resto de la persona no cambia). */
  updateSessionExpiry(expiresAt: string): void {
    this.userState.update((user) => (user ? { ...user, sessionExpiresAt: expiresAt } : user));
  }

  /** El backend confirmó una identidad válida (login o restauración) aunque aún no haya usuario local. */
  markIdentity(): void {
    this.identityState.set(true);
  }

  setUser(user: CurrentUser): void {
    this.userState.set(user);
    this.writeHint(user.sessionRefreshable === true);
  }

  /** ¿La última sesión de este navegador era renovable? (la cookie de refresh es HttpOnly: no se puede mirar). */
  hadRefreshableSession(): boolean {
    try {
      return localStorage.getItem(REFRESH_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** Restituye la pista (p. ej. tras un fallo transitorio al arrancar, para no perder la posibilidad de renovar). */
  rememberRefreshable(): void {
    this.writeHint(true);
  }

  clear(): void {
    this.writeHint(false);
    this.identityState.set(false);
    this.userState.set(null);
  }
}
