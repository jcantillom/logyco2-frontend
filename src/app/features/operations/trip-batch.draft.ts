import { GridRow, PlaceCell, blankRow, isBlank } from './trip-batch.view';

/** Lo escrito en la cuadrícula «Varios», guardado en este navegador hasta que se guarde o se descarte. Nunca se envía solo; las filas ya guardadas no entran. */
export interface BatchDraftRow {
  readonly plate: string;
  readonly dateText: string;
  readonly origin: { readonly text: string; readonly code: string | null; readonly label: string | null };
  readonly destination: { readonly text: string; readonly code: string | null; readonly label: string | null };
  readonly cargo: string;
  readonly km: string;
  readonly consumption: string;
  readonly consumptionUnit: string;
  readonly efficiency: string;
  readonly efficiencyUnit: string;
}

export interface BatchDraft {
  readonly version: 1;
  readonly rows: readonly BatchDraftRow[];
}

const PREFIX = 'logyco2.trip-batch-draft';

/** Un borrador por persona y empresa. */
export const batchDraftKey = (organizationId: string, userId: string): string => `${PREFIX}.${organizationId}.${userId}`;

const cellOf = (cell: PlaceCell): BatchDraftRow['origin'] => ({ text: cell.text, code: cell.place?.code ?? null, label: cell.place?.label ?? null });

export const toDraft = (rows: readonly GridRow[]): BatchDraft => ({
  version: 1,
  rows: rows
    .filter((row) => !row.saved && !isBlank(row))
    .map((row) => ({
      plate: row.plate,
      dateText: row.dateText,
      origin: cellOf(row.origin),
      destination: cellOf(row.destination),
      cargo: row.cargo,
      km: row.km,
      consumption: row.consumption,
      consumptionUnit: row.consumptionUnit,
      efficiency: row.efficiency,
      efficiencyUnit: row.efficiencyUnit,
    })),
});

const restoredCell = (cell: BatchDraftRow['origin']): PlaceCell =>
  cell.code && cell.label ? { text: cell.label, place: { code: cell.code, label: cell.label }, options: [], state: 'resolved' } : { text: cell.text, place: null, options: [], state: cell.text ? 'typed' : 'empty' };

/** Filas nuevas (con referencia propia) a partir del borrador. */
export const fromDraft = (draft: BatchDraft): readonly GridRow[] =>
  draft.rows.map((row) => ({ ...blankRow(), plate: row.plate, dateText: row.dateText, origin: restoredCell(row.origin), destination: restoredCell(row.destination), cargo: row.cargo, km: row.km, consumption: row.consumption, consumptionUnit: row.consumptionUnit, efficiency: row.efficiency, efficiencyUnit: row.efficiencyUnit }));

const text = (value: unknown): value is string => typeof value === 'string';
const isCell = (value: unknown): boolean => {
  const cell = value as Partial<BatchDraftRow['origin']> | null;

  return !!cell && text(cell.text) && (cell.code === null || text(cell.code)) && (cell.label === null || text(cell.label));
};

const isDraft = (value: unknown): value is BatchDraft => {
  const draft = value as Partial<BatchDraft> | null;

  return (
    !!draft &&
    draft.version === 1 &&
    Array.isArray(draft.rows) &&
    draft.rows.every((row) => ['plate', 'dateText', 'cargo', 'km', 'consumption', 'consumptionUnit', 'efficiency', 'efficiencyUnit'].every((key) => text((row as unknown as Record<string, unknown>)[key])) && isCell(row.origin) && isCell(row.destination))
  );
};

/** Lee el borrador; sin almacenamiento, con datos dañados o de otra versión, es «no hay». */
export function readBatchDraft(key: string): BatchDraft | null {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    return isDraft(parsed) && parsed.rows.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/** Guarda el borrador (o lo borra si no hay filas con contenido); `false` si el navegador no deja. */
export function writeBatchDraft(key: string, draft: BatchDraft): boolean {
  try {
    if (draft.rows.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(draft));

    return draft.rows.length > 0;
  } catch {
    return false;
  }
}
