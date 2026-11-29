/** Una clave nueva por intento: un UUID (36 caracteres entre letras, números y guion, dentro de lo que acepta el servidor). */
const newKey = (): string => crypto.randomUUID();

/**
 * La `Idempotency-Key` de un intento de registro: la misma mientras el cuerpo (sin `confirm_distinct`) sea el mismo, para reintentar sin duplicar (corte de red, `COMPANY_BUSY`,
 * «es otro viaje»); otra si la persona cambió algún dato; y otra después de guardar con éxito (`reset`).
 */
export class AttemptKey {
  private current: { readonly key: string; readonly signature: string } | null = null;

  keyFor(input: object): string {
    const signature = JSON.stringify({ ...input, confirmDistinct: undefined });

    if (this.current?.signature !== signature) this.current = { key: newKey(), signature };

    return this.current.key;
  }

  reset(): void {
    this.current = null;
  }
}
