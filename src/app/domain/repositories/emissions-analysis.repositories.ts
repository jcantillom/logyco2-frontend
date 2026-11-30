import { Observable } from 'rxjs';
import { AnalysisOptions, EmissionsAnalysis, EmissionsAnalysisQuery } from '../models/emissions-analysis';

/** Puerto de «Análisis de emisiones» (solo lectura): un endpoint agregado con todos los bloques y otro con las opciones de los filtros. */
export abstract class EmissionsAnalysisRepository {
  abstract analysis(organizationId: string, query: EmissionsAnalysisQuery): Observable<EmissionsAnalysis>;
  abstract options(organizationId: string): Observable<AnalysisOptions>;
}
