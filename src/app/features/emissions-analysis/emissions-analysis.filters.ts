import { CompareMode, ContributorDimension } from '../../domain/models/emissions-analysis';
import { validCustomRange } from '../my-emissions/my-emissions.period';
import { DEFAULT_COMPARE } from './emissions-analysis.view';

/** Estado de los filtros en la dirección (`?from&to&fuel&config&compare…`): lectura validada (lo desconocido cae al valor por defecto) y escritura canónica. */

export const COMPARE_MODES: readonly CompareMode[] = ['previous', 'year_ago', 'custom', 'none'];
export const DIMENSIONS_IDS: readonly ContributorDimension[] = ['route', 'configuration', 'fuel'];
export const DEFAULT_DIMENSION: ContributorDimension = 'route';

/** Códigos de combustible y configuración del catálogo: mayúsculas, dígitos y guion bajo. La existencia real se valida con las opciones del servidor. */
const CODE = /^[A-Z0-9_]{1,40}$/;

export interface ParamSource {
  get(name: string): string | null;
}

export type UrlPeriod = { readonly kind: 'default' } | { readonly kind: 'all' } | { readonly kind: 'range'; readonly from: string; readonly to: string };

export interface AnalysisUrlState {
  readonly period: UrlPeriod;
  readonly fuel: string | null;
  readonly configuration: string | null;
  readonly compare: CompareMode;
  readonly compareFrom: string;
  readonly compareTo: string;
  readonly by: ContributorDimension;
}

export function parseAnalysisUrl(params: ParamSource): AnalysisUrlState {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const cfrom = params.get('cfrom') ?? '';
  const cto = params.get('cto') ?? '';
  const fuel = params.get('fuel');
  const configuration = params.get('config');
  const requested = COMPARE_MODES.find((m) => m === params.get('compare')) ?? DEFAULT_COMPARE;
  const customOk = validCustomRange(cfrom, cto);
  const by = DIMENSIONS_IDS.find((d) => d === params.get('by')) ?? DEFAULT_DIMENSION;

  return {
    period: validCustomRange(from, to) ? { kind: 'range', from, to } : params.get('period') === 'all' ? { kind: 'all' } : { kind: 'default' },
    fuel: fuel && CODE.test(fuel) ? fuel : null,
    configuration: configuration && CODE.test(configuration) ? configuration : null,
    // «Personalizado» sin dos fechas válidas vuelve al valor por defecto: no se puede pedir.
    compare: requested === 'custom' && !customOk ? DEFAULT_COMPARE : requested,
    compareFrom: requested === 'custom' && customOk ? cfrom : '',
    compareTo: requested === 'custom' && customOk ? cto : '',
    by,
  };
}

/** Parámetros canónicos para la dirección: solo lo que se aparta del valor por defecto (`null` los quita). */
export function toAnalysisUrl(state: {
  readonly period: UrlPeriod;
  readonly fuel: string | null;
  readonly configuration: string | null;
  readonly compare: CompareMode;
  readonly compareFrom: string;
  readonly compareTo: string;
  readonly by: ContributorDimension;
}): Readonly<Record<string, string | null>> {
  const custom = state.compare === 'custom' && validCustomRange(state.compareFrom, state.compareTo);

  return {
    from: state.period.kind === 'range' ? state.period.from : null,
    to: state.period.kind === 'range' ? state.period.to : null,
    period: state.period.kind === 'all' ? 'all' : null,
    fuel: state.fuel,
    config: state.configuration,
    compare: state.compare === DEFAULT_COMPARE || (state.compare === 'custom' && !custom) ? null : state.compare,
    cfrom: custom ? state.compareFrom : null,
    cto: custom ? state.compareTo : null,
    by: state.by === DEFAULT_DIMENSION ? null : state.by,
  };
}

/** Compara dos juegos de parámetros por valor (ignora los `null` y el orden). */
export function sameParams(a: Readonly<Record<string, string | null>>, b: Readonly<Record<string, string | null>>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  return [...keys].every((k) => (a[k] ?? null) === (b[k] ?? null));
}

/** Los parámetros de la dirección, tal como están escritos (sin validar), para saber si hay que reescribirla. */
export function rawParams(params: ParamSource): Readonly<Record<string, string | null>> {
  return Object.fromEntries(['from', 'to', 'period', 'fuel', 'config', 'compare', 'cfrom', 'cto', 'by'].map((k) => [k, params.get(k)]));
}

/** Los mismos parámetros ya validados y en su forma canónica (lo desconocido cae al valor por defecto). */
export const canonicalParams = (params: ParamSource): Readonly<Record<string, string | null>> => toAnalysisUrl(parseAnalysisUrl(params));
