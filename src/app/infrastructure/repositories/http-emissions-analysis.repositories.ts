import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AnalysisOptions, EmissionsAnalysis, EmissionsAnalysisQuery } from '../../domain/models/emissions-analysis';
import { EmissionsAnalysisRepository } from '../../domain/repositories/emissions-analysis.repositories';
import { AnalysisDto, AnalysisOptionsDto } from '../dto/emissions-analysis.dto';
import { ApiClient, QueryParams } from '../http/api-client';
import { toAnalysisOptions, toEmissionsAnalysis } from '../mappers/emissions-analysis.mappers';

/** Parámetros del endpoint: `from`/`to` juntos o ninguno; `compare_from`/`compare_to` solo con `compare=custom`; los filtros vacíos no viajan. */
export function analysisParams(query: EmissionsAnalysisQuery): QueryParams {
  const custom = query.compare === 'custom' && query.compareRange;

  return {
    from: query.period?.from,
    to: query.period?.to,
    fuel_code: query.fuelCode || undefined,
    configuration_code: query.configurationCode || undefined,
    compare: query.compare,
    compare_from: custom ? query.compareRange?.from : undefined,
    compare_to: custom ? query.compareRange?.to : undefined,
    by: query.by,
    top: query.top,
  };
}

@Injectable()
export class HttpEmissionsAnalysisRepository extends EmissionsAnalysisRepository {
  private readonly api = inject(ApiClient);

  analysis(organizationId: string, query: EmissionsAnalysisQuery): Observable<EmissionsAnalysis> {
    return this.api.get<AnalysisDto>(`/organizations/${encodeURIComponent(organizationId)}/emissions/analysis`, analysisParams(query)).pipe(map(toEmissionsAnalysis));
  }

  options(organizationId: string): Observable<AnalysisOptions> {
    return this.api.get<AnalysisOptionsDto>(`/organizations/${encodeURIComponent(organizationId)}/emissions/analysis/options`).pipe(map(toAnalysisOptions));
  }
}
