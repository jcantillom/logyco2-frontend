import { Observable } from 'rxjs';
import { PasswordResetCheck } from '../models/password-reset';

/** Recuperar la contraseña corporativa con un código de un solo uso. Público: el enlace del correo es la credencial. */
export abstract class PasswordResetRepository {
  /** Pide el enlace. El backend responde siempre igual (no revela si el correo existe). */
  abstract request(email: string): Observable<void>;
  abstract validate(code: string): Observable<PasswordResetCheck>;
  abstract confirm(code: string, newPassword: string): Observable<void>;
}
