import { FreightVehicle } from '../../domain/models/emissions';
import { Vehicle } from '../../domain/models/vehicles';

/** Texto de apoyo cuando el código de configuración no está en el catálogo normativo. */
export const UNRECOGNIZED_CONFIGURATION = 'Sin configuración reconocida';
export const UNRECOGNIZED_CONFIGURATION_HINT = 'Sin configuración reconocida: complétala en la ficha.';

/** Palabras del vocabulario de carga que llegan sin tilde en los archivos en mayúsculas. Solo cambia la presentación, nunca el dato. */
const ACCENTED: Readonly<Record<string, string>> = {
  tractocamion: 'tractocamión',
  camion: 'camión',
  furgon: 'furgón',
  planchon: 'planchón',
  grua: 'grúa',
  rigido: 'rígido',
  minibus: 'minibús',
  microbus: 'microbús',
  trailer: 'tráiler',
  tandem: 'tándem',
  carroceria: 'carrocería',
};

const LETTERS = /\p{L}/u;
const hasLetters = (text: string): boolean => LETTERS.test(text);

/** `true` si el texto está escrito todo en mayúsculas (como llegan los archivos de carga). */
const isShouting = (text: string): boolean => hasLetters(text) && text === text.toLocaleUpperCase('es');

/**
 * Texto libre del tipo de vehículo para mostrar: lo que llega TODO EN MAYÚSCULAS («TRACTOCAMION DE DOS EJES») pasa a minúsculas con la
 * primera letra en mayúscula y las tildes habituales («Tractocamión de dos ejes»). Lo que ya viene en minúsculas o mixto solo se limpia
 * de espacios. Los códigos con números («C2S1», «6X4») se dejan como están. Vacío o `null`: «—».
 */
export function vehicleTypeText(raw: string | null | undefined): string {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim();

  if (!clean) return '—';

  if (!isShouting(clean)) return clean;

  const words = clean.toLocaleLowerCase('es').split(' ').map((word) => (/\d/.test(word) ? word.toLocaleUpperCase('es') : (ACCENTED[word] ?? word)));

  return words.join(' ').replace(/^\p{L}/u, (first) => first.toLocaleUpperCase('es'));
}

/** Nombre del tipo para la lista y el detalle: el del catálogo cuando la configuración es conocida; si no, el texto libre normalizado. */
export function vehicleTypeLabel(vehicle: Pick<Vehicle, 'configurationCode' | 'configurationRecognized' | 'vehicleType'>, catalog: readonly FreightVehicle[] | undefined): string {
  const entry = vehicle.configurationRecognized && vehicle.configurationCode ? catalog?.find((item) => item.code === vehicle.configurationCode) : undefined;

  return entry?.name ? entry.name : vehicleTypeText(vehicle.vehicleType);
}

/** La configuración tiene código pero no está en el catálogo: se avisa con texto claro y una pista de qué hacer. */
export const isUnrecognizedConfiguration = (vehicle: Pick<Vehicle, 'configurationCode' | 'configurationRecognized'>): boolean => !!vehicle.configurationCode && !vehicle.configurationRecognized;
