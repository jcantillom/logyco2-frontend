import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ReportFile, ReportFormat, ReportPeriods, ReportQuery } from '../../domain/models/reports';
import { ReportsRepository } from '../../domain/repositories/reports.repositories';
import { ReportPeriodsDto } from '../dto/reports.dto';
import { ApiClient, QueryParams } from '../http/api-client';
import { toReportPeriods } from '../mappers/reports.mappers';

const base = (organizationId: string): string => `/organizations/${encodeURIComponent(organizationId)}/reports/periods`;

/** Los mismos parámetros en el listado y en la descarga; `from` y `to` viajan juntos o no viajan. */
function params(query: ReportQuery): QueryParams {
  return {
    granularity: query.granularity,
    from: query.period?.from,
    to: query.period?.to,
    group_by: query.groupBy,
    fuel: query.fuel,
    vehicle_configuration: query.vehicleConfiguration,
    plate: query.plate,
    import_file_id: query.importFileId,
  };
}

@Injectable()
export class HttpReportsRepository extends ReportsRepository {
  private readonly api = inject(ApiClient);

  periods(organizationId: string, query: ReportQuery): Observable<ReportPeriods> {
    return this.api.get<ReportPeriodsDto>(base(organizationId), params(query)).pipe(map(toReportPeriods));
  }

  download(organizationId: string, query: ReportQuery, format: ReportFormat): Observable<ReportFile> {
    return this.api.getFile(`${base(organizationId)}/download`, { ...params(query), format });
  }
}
