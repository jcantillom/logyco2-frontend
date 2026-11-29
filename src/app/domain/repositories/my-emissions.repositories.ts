import { Observable } from 'rxjs';
import { AppliedFactors, EmissionsReportFile, IntensityReport } from '../models/my-emissions';
import { PeriodRange } from '../models/period';

/** Puerto de «Mis emisiones» (solo lectura): intensidad, factores aplicados e informe PDF del periodo. Las cifras y la metodología salen de `FootprintRepository` y `MethodologyRepository`. */
export abstract class MyEmissionsRepository {
  /** Sin `period` se calcula sobre todo el historial; con `period`, `from` y `to` viajan juntos. */
  abstract intensity(organizationId: string, period?: PeriodRange): Observable<IntensityReport>;
  abstract appliedFactors(organizationId: string, period?: PeriodRange): Observable<AppliedFactors>;
  /** Informe PDF del periodo (con `period`, `from` y `to` viajan juntos; sin él, todo el historial). */
  abstract report(organizationId: string, period?: PeriodRange): Observable<EmissionsReportFile>;
}
