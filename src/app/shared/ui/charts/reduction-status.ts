/** Estado de avance del plan de reducción (contrato D12: `progress.status`). */
export type ProgressStatus = 'AHEAD' | 'ON_TRACK' | 'AT_RISK' | 'OFF_TRACK' | 'INSUFFICIENT_DATA';

export type StatusGlyph = 'arrow-up' | 'check' | 'triangle' | 'cross' | 'dashed';

export interface StatusMeta {
  readonly label: string;
  /** Forma que acompaña al color: el estado nunca se comunica solo con el color. */
  readonly glyph: StatusGlyph;
  readonly tone: 'success' | 'warning' | 'danger' | 'neutral';
  /** Token de color del texto/forma (se redefine en tema oscuro). */
  readonly ink: string;
  readonly soft: string;
}

export const STATUS_META: Readonly<Record<ProgressStatus, StatusMeta>> = {
  AHEAD: { label: 'Adelantado', glyph: 'arrow-up', tone: 'success', ink: 'var(--c-success)', soft: 'var(--c-success-bg)' },
  ON_TRACK: { label: 'Vas al ritmo', glyph: 'check', tone: 'success', ink: 'var(--c-success)', soft: 'var(--c-success-bg)' },
  AT_RISK: { label: 'En riesgo', glyph: 'triangle', tone: 'warning', ink: 'var(--c-warning)', soft: 'var(--c-warning-bg)' },
  OFF_TRACK: { label: 'Fuera de ritmo', glyph: 'cross', tone: 'danger', ink: 'var(--c-danger)', soft: 'var(--c-danger-bg)' },
  INSUFFICIENT_DATA: { label: 'Faltan datos', glyph: 'dashed', tone: 'neutral', ink: 'var(--c-info)', soft: 'var(--c-info-bg)' },
};

/** Metadatos del estado; un valor desconocido del servidor cae en «Faltan datos» (nunca un estado inventado). */
export function statusMeta(status: string | null | undefined): StatusMeta & { readonly status: ProgressStatus } {
  const known = status && Object.prototype.hasOwnProperty.call(STATUS_META, status) ? (status as ProgressStatus) : 'INSUFFICIENT_DATA';

  return { status: known, ...STATUS_META[known] };
}
