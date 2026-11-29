import { ManualPlace } from '../../domain/models/manual-trips';

/** Cómo quedó un municipio escrito en la cuadrícula frente al catálogo: nunca se elige uno por la persona si hay duda. */
export type PlaceMatch =
  | { readonly kind: 'resolved'; readonly place: ManualPlace }
  | { readonly kind: 'ambiguous'; readonly options: readonly ManualPlace[] }
  | { readonly kind: 'none' };

const strip = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** El nombre del municipio sin el departamento ni la designación «D.C.» de las capitales («Bogotá D.C.» → «bogota»). */
const municipalityOf = (label: string): string => (label.split(',')[0] ?? label).replace(/\s+d\.?\s?c\.?$/i, '');

/**
 * Empareja lo escrito con los resultados del catálogo: un nombre exacto (o «Municipio, Departamento» exacto) único se toma; si varios municipios se llaman igual
 * o solo hay parecidos, se devuelven todos para que la persona elija; sin resultados, `none`.
 */
export function matchPlace(text: string, results: readonly ManualPlace[]): PlaceMatch {
  const wanted = strip(text);

  if (!wanted || results.length === 0) return { kind: 'none' };

  const byLabel = results.filter((place) => strip(place.label) === wanted);

  if (byLabel.length === 1) return { kind: 'resolved', place: byLabel[0] };

  const byName = results.filter((place) => strip(municipalityOf(place.label)) === wanted);

  if (byName.length === 1) return { kind: 'resolved', place: byName[0] };

  return { kind: 'ambiguous', options: byName.length > 1 ? byName : results };
}
