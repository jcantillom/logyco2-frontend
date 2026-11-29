/** Copia texto al portapapeles; `false` si el navegador no lo permite (el llamador muestra el texto para copiarlo a mano). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}
