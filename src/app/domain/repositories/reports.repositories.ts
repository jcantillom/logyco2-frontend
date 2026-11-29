import { Observable } from 'rxjs';
import { ReportFile, ReportFormat, ReportPeriods, ReportQuery } from '../models/reports';

/** Puerto de «Reportes»: emisiones de la empresa por periodo (solo lectura) y su descarga en Excel o CSV. */
export abstract class ReportsRepository {
  abstract periods(organizationId: string, query: ReportQuery): Observable<ReportPeriods>;
  abstract download(organizationId: string, query: ReportQuery, format: ReportFormat): Observable<ReportFile>;
}
