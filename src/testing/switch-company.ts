import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../app/core/auth/session.store';
import { ContextResetRegistry } from '../app/core/org/context-reset';

/**
 * Solo pruebas: simula que la empresa activa cambia en tiempo de ejecución (en producción una persona pertenece a una sola empresa, así que no hay selector).
 * Pone la membresía pedida primera en la sesión (la empresa activa es la primera) y descarta el estado registrado, igual que al cambiar de contexto.
 */
export function switchCompany(organizationId: string): void {
  const session = TestBed.inject(SessionStore);
  const user = session.user();
  const target = user?.memberships.find((m) => m.organization.id === organizationId);

  if (!user || !target) throw new Error(`switchCompany: la sesión no tiene membresía en ${organizationId}`);
  session.setUser({ ...user, memberships: [target, ...user.memberships.filter((m) => m !== target)] });
  TestBed.inject(ContextResetRegistry).resetAll();
}
