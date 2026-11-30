/** Resultado de validar el enlace de restablecimiento: solo el correo enmascarado (nunca el completo). */
export interface PasswordResetCheck {
  readonly emailHint: string;
}
