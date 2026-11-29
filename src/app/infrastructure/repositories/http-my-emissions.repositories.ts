import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AppliedFactors, EmissionsReportFile, IntensityReport } from '../../domain/models/my-emissions';
import { PeriodRange } from '../../domain/models/period';
import { MyEmissionsRepository } from '../../domain/repositories/my-emissions.repositories';
import { AppliedFactorsDto, IntensityDto } from '../dto/my-emissions.dto';
import { ApiClient } from '../http/api-client';
import { toAppliedFactors, toIntensityReport } from '../mappers/my-emissions.mappers';

@Injectable()
export class HttpMyEmissionsRepository extends MyEmissionsRepository {
  private readonly api = inject(ApiClient);

  intensity(organizationId: string, period?: PeriodRange): Observable<IntensityReport> {
    return this.api.get<IntensityDto>(`/organizations/${encodeURIComponent(organizationId)}/emissions/intensity`, { from: period?.from, to: period?.to }).pipe(map(toIntensityReport));
  }

  appliedFactors(organizationId: string, period?: PeriodRange): Observable<AppliedFactors> {
    return this.api.get<AppliedFactorsDto>(`/organizations/${encodeURIComponent(organizationId)}/emissions/applied-factors`, { from: period?.from, to: period?.to }).pipe(map(toAppliedFactors));
  }

  report(organizationId: string, period?: PeriodRange): Observable<EmissionsReportFile> {
    return this.api.getFile(`/organizations/${encodeURIComponent(organizationId)}/emissions/my-emissions/report`, { from: period?.from, to: period?.to, format: 'pdf' });
  }
}
