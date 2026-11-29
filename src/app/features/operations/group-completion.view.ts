import { CompletionGroupKind, CompletionSuggestedAction } from '../../domain/models/completion-groups';

export const GROUP_PAGE_SIZE = 8;
export const GROUP_MIN_PAGE_SIZE = 3;
export const GROUP_HELPER = 'Los kilómetros los declara su empresa. LoGyCO₂ no propone ni calcula una distancia para viajes dentro de un mismo municipio.';
export const GROUP_VALUE_BASIS = 'Promedio declarado por la empresa';
export const GROUP_KM_HEADER = 'Km por viaje (promedio declarado)';

export const KIND_LABELS: Readonly<Record<CompletionGroupKind, string>> = { municipality: 'Distancias por municipio', vehicle: 'Vehículos' };

export const EMPTY_TEXT: Readonly<Record<CompletionGroupKind, string>> = {
  municipality: 'No hay viajes por completar por municipio',
  vehicle: 'No hay vehículos con datos por completar',
};

export const ACTION_LABELS: Readonly<Record<CompletionSuggestedAction, string>> = {
  DECLARE_DISTANCE_BY_MUNICIPALITY: 'Declarar los km por viaje',
  SET_VEHICLE_CONFIGURATION: 'Elegir la configuración',
  SET_VEHICLE_FUEL: 'Elegir el combustible',
  DECLARE_VEHICLE_EFFICIENCY: 'Declarar el rendimiento',
};

const COUNT = new Intl.NumberFormat('es-CO');
const KG = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export const countOf = (value: number): string => COUNT.format(value);
export const kgOf = (value: number): string => KG.format(value);

/** Texto escrito por la persona (coma o punto decimal) como número con punto; `null` si no es un número simple. */
export function parseKm(text: string): string | null {
  const clean = text.trim().replace(/\s/g, '').replace(',', '.');

  return /^\d+(\.\d+)?$/.test(clean) ? clean : null;
}

/** Mensaje de validación de un km escrito; `null` si está vacío o es válido. Los topes vienen del servidor (`form`). */
export function kmProblem(text: string, limits: { readonly max: number | null }): string | null {
  if (text.trim() === '') return null;

  const clean = parseKm(text);

  if (clean === null) return 'Escribe un número, con coma o punto decimal.';

  const value = Number(clean);

  if (value <= 0) return 'Debe ser mayor que 0.';

  return limits.max !== null && value > limits.max ? `No puede superar ${COUNT.format(limits.max)} km.` : null;
}

/** «Se calculan 120 · quedan 5 pendientes» (lo que el servidor previó para el municipio). */
export function rowStatusText(row: { readonly affected: number; readonly wouldCalculate: number; readonly wouldRemainPending: number }): string {
  if (row.affected === 0) return 'Sin viajes por completar';

  const parts = [`Se calculan ${countOf(row.wouldCalculate)}`];

  if (row.wouldRemainPending > 0) parts.push(`quedan ${countOf(row.wouldRemainPending)} pendientes`);

  return parts.join(' · ');
}
