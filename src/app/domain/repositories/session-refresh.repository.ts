import { Observable } from 'rxjs';
import { RefreshedSession } from '../models/identity';

/**
 * Renovación de la sesión sin pedir credenciales. Contrato aparte de `AuthRepository` para que quien solo
 * inicia o cierra sesión no dependa de ella.
 */
export abstract class SessionRefreshRepository {
  /**
   * Pide al backend renovar la sesión (los tokens viajan en cookies HttpOnly; aquí solo vuelve la nueva caducidad).
   * Error 401: el refresh no vale y hay que iniciar sesión. Cualquier otro error es transitorio (la sesión sigue).
   */
  abstract refresh(): Observable<RefreshedSession>;
}
