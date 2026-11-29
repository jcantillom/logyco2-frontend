import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
import { REPORTS_DOWNLOAD_URL, REPORTS_URL, reportPeriodsDto } from '../../../testing/reports';
import { ReportFile, ReportPeriods } from '../../domain/models/reports';
import { ReportsRepository } from '../../domain/repositories/reports.repositories';

describe('HttpReportsRepository', () => {
  let http: HttpTestingController;
  let repository: ReportsRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(ReportsRepository);
  });
  afterEach(() => http.verify());

  it('el listado envía todos los parámetros con el nombre del API a GET …/reports/periods y entrega el dominio', () => {
    let result: ReportPeriods | null = null;
    repository
      .periods(ORG_ENVIA.id, { granularity: 'week', period: { from: '2026-01-01', to: '2026-03-31' }, groupBy: 'fuel', fuel: 'DIESEL', vehicleConfiguration: 'C2S3', plate: 'ABC123', importFileId: 'imp-1' })
      .subscribe((r) => (result = r));
    const request = http.expectOne((r) => r.url === REPORTS_URL);

    expect(request.request.method).toBe('GET');
    expect(Object.fromEntries(request.request.params.keys().map((k) => [k, request.request.params.get(k)]))).toEqual({
      granularity: 'week', from: '2026-01-01', to: '2026-03-31', group_by: 'fuel', fuel: 'DIESEL', vehicle_configuration: 'C2S3', plate: 'ABC123', import_file_id: 'imp-1',
    });
    request.flush({ data: reportPeriodsDto(), meta: {} });
    expect((result as ReportPeriods | null)?.totals.kgCo2).toBe(1500.25);
  });

  it('sin periodo ni filtros solo envía la granularidad (el servidor deriva el rango)', () => {
    repository.periods(ORG_ENVIA.id, { granularity: 'month' }).subscribe();
    const request = http.expectOne((r) => r.url === REPORTS_URL);

    expect(request.request.params.keys()).toEqual(['granularity']);
    request.flush({ data: reportPeriodsDto(), meta: {} });
  });

  it('la descarga usa los mismos parámetros más `format`, pide un Blob y lee el nombre de Content-Disposition', () => {
    let file: ReportFile | null = null;
    repository.download(ORG_ENVIA.id, { granularity: 'month', period: { from: '2026-01-01', to: '2026-12-31' }, fuel: 'DIESEL' }, 'csv').subscribe((f) => (file = f));
    const request = http.expectOne((r) => r.url === REPORTS_DOWNLOAD_URL);

    expect(request.request.responseType).toBe('blob');
    expect([request.request.params.get('format'), request.request.params.get('granularity'), request.request.params.get('fuel'), request.request.params.get('from')]).toEqual(['csv', 'month', 'DIESEL', '2026-01-01']);
    request.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="emisiones-mensual_20260101_20261231.csv"' } });
    expect((file as ReportFile | null)?.fileName).toBe('emisiones-mensual_20260101_20261231.csv');
  });

  it('sin Content-Disposition legible el nombre llega nulo (la facade usa el patrón de respaldo)', () => {
    let file: ReportFile | null = null;
    repository.download(ORG_ENVIA.id, { granularity: 'month' }, 'xlsx').subscribe((f) => (file = f));
    http.expectOne((r) => r.url === REPORTS_DOWNLOAD_URL).flush(new Blob(['x']));

    expect((file as ReportFile | null)?.fileName).toBeNull();
  });
});
