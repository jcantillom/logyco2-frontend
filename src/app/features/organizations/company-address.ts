/** Códigos ISO 3166-1 alfa-2 que se muestran con su nombre en español (el servidor guarda el código dentro de la dirección). */
const COUNTRY_NAMES = new Intl.DisplayNames(['es'], { type: 'region' });

const fold = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');

/** Un segmento de exactamente dos letras mayúsculas es un código de país («CO»); devuelve su nombre («Colombia») o `null`. */
function countryOf(segment: string): string | null {
  if (!/^[A-Z]{2}$/.test(segment)) return null;

  try {
    const name = COUNTRY_NAMES.of(segment);

    return name && name !== segment ? name : null;
  } catch {
    return null;
  }
}

const segmentsOf = (text: string | null): string[] =>
  (text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Dirección legible de la empresa: «Carrera 64 No. 67B – 35, Medellín, Colombia». Une dirección y ciudad sin repetir la ciudad si ya viene
 * dentro de la dirección, y reemplaza el código de país («CO») por su nombre, siempre al final. Sin ninguno de los dos, `null`.
 */
export function companyAddressText(address: string | null, city: string | null): string | null {
  const street: string[] = [];
  const cities: string[] = [];
  let country: string | null = null;

  for (const segment of [...segmentsOf(address), ...segmentsOf(city)]) {
    const named = countryOf(segment);

    if (named) country = named;
    else if (segmentsOf(city).includes(segment)) cities.push(segment);
    else street.push(segment);
  }

  const cityKeys = new Set(cities.map(fold));
  const seen = new Set<string>();
  const parts = [...street, ...cities].filter((part) => {
    const key = fold(part);

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });

  // La ciudad va después de la calle: si venía dentro de la dirección, queda una sola vez al final de los datos postales.
  const ordered = [...parts.filter((p) => !cityKeys.has(fold(p))), ...parts.filter((p) => cityKeys.has(fold(p)))];

  if (country) ordered.push(country);

  return ordered.length > 0 ? ordered.join(', ') : null;
}
