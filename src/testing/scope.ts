import { ScopeBreakdown } from '../app/domain/models/ghg-scope';
import { ScopeBreakdownDto } from '../app/infrastructure/dto/scope.dto';
import { toScopeBreakdown } from '../app/infrastructure/mappers/scope.mappers';

/** Reparto por alcance que suma 5 250 kg y 10 viajes (los de `intensityDto`): 20,0 + 40,0 + 40,0 = 100,0 %. */
export const scopeDto = (overrides: Partial<ScopeBreakdownDto> = {}): ScopeBreakdownDto => ({
  scope_1: { kg_co2: 1050, trips: 2, pct: 20 },
  scope_3_cat4: { kg_co2: 2100, trips: 4, pct: 40 },
  unclassified: { kg_co2: 2100, trips: 4, pct: 40 },
  ...overrides,
});

/** Todo sin clasificar: es lo que hoy entrega el servidor mientras ningún vehículo tiene la propiedad declarada. */
export const unclassifiedOnlyDto = (kg = 5250, trips = 10): ScopeBreakdownDto => ({
  scope_1: { kg_co2: 0, trips: 0, pct: 0 },
  scope_3_cat4: { kg_co2: 0, trips: 0, pct: 0 },
  unclassified: { kg_co2: kg, trips, pct: 100 },
});

export const buildScope = (overrides: Partial<ScopeBreakdownDto> = {}): ScopeBreakdown => toScopeBreakdown(scopeDto(overrides))!;
