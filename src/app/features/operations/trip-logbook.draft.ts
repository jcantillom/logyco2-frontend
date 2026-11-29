import { DeclaredDistanceSource } from '../../domain/models/manual-trips';

/** Lo escrito en «Registrar viaje», guardado en este navegador hasta que el viaje se guarde o se descarte. Nunca se envía solo. */
export interface LogbookDraft {
  readonly version: 1;
  readonly date: string;
  readonly plate: string;
  readonly origin: { readonly code: string; readonly label: string } | null;
  readonly destination: { readonly code: string; readonly label: string } | null;
  readonly cargo: string;
  readonly consumption: string;
  readonly consumptionUnit: string;
  readonly fuel: string;
  readonly distance: string;
  readonly distanceSource: DeclaredDistanceSource;
  /** Rendimiento declarado del viaje (los borradores anteriores no lo traen). */
  readonly efficiency?: string;
  readonly efficiencyUnit?: string;
}

const PREFIX = 'logyco2.trip-logbook-draft';

/** Un borrador por persona y empresa: lo de una no aparece en la otra. */
export const draftKey = (organizationId: string, userId: string): string => `${PREFIX}.${organizationId}.${userId}`;

/** ¿Hay algo más que el vehículo y la fecha? Un vehículo suelto no merece un borrador. */
export const draftHasContent = (draft: LogbookDraft): boolean => !!(draft.origin || draft.destination || draft.cargo.trim() || draft.consumption.trim() || draft.distance.trim() || !!draft.efficiency?.trim());

const isPlace = (value: unknown): value is { code: string; label: string } => !!value && typeof (value as { code?: unknown }).code === 'string' && typeof (value as { label?: unknown }).label === 'string';

const isDraft = (value: unknown): value is LogbookDraft => {
  const draft = value as Partial<LogbookDraft> | null;

  return (
    !!draft &&
    draft.version === 1 &&
    ['date', 'plate', 'cargo', 'consumption', 'consumptionUnit', 'fuel', 'distance'].every((key) => typeof draft[key as keyof LogbookDraft] === 'string') &&
    (draft.origin === null || isPlace(draft.origin)) &&
    (draft.destination === null || isPlace(draft.destination)) &&
    (draft.distanceSource === 'USER' || draft.distanceSource === 'ODOMETER') &&
    (draft.efficiency === undefined || typeof draft.efficiency === 'string') &&
    (draft.efficiencyUnit === undefined || typeof draft.efficiencyUnit === 'string')
  );
};

/** Lee el borrador; sin almacenamiento, con datos dañados o de otra versión, es «no hay». */
export function readDraft(key: string): LogbookDraft | null {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Guarda el borrador; `false` si el navegador no deja (la pantalla funciona igual, solo no recuerda). */
export function writeDraft(key: string, draft: LogbookDraft): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft));

    return true;
  } catch {
    return false;
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* sin almacenamiento: no había nada que borrar */
  }
}
