import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_ENVIA } from '../../../testing/builders';
import { APPLIED_FACTORS_URL, INTENSITY_URL, appliedFactorsDto, intensityDto } from '../../../testing/my-emissions';
import { provideTestApp } from '../../../testing/providers';
import { AppliedFactors, EmissionsReportFile, IntensityReport } from '../../domain/models/my-emissions';
import { MyEmissionsRepository } from '../../domain/repositories/my-emissions.repositories';

const REPORT_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/my-emissions/report`;

describe('HttpMyEmissionsRepository', () => {
  let http: HttpTestingController;
  let repository: MyEmissionsRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(MyEmissionsRepository);
  });
  afterEach(() => http.verify());

  it('intensity: GET /organizations/{org}/emissions/intensity con from y to juntos y entrega el modelo de dominio', () => {
    let result: IntensityReport | null = null;
    repository.intensity(ORG_ENVIA.id, { from: '2026-01-01', to: '2026-12-31' }).subscribe((r) => (result = r));
    const request = http.expectOne((r) => r.url === INTENSITY_URL);

    expect(request.request.method).toBe('GET');
    expect([request.request.params.get('from'), request.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
    request.flush({ data: intensityDto() });
    expect((result as IntensityReport | null)?.totals.kgCo2).toBe(5250);
  });

  it('applied-factors: GET /organizations/{org}/emissions/applied-factors con el periodo y entrega el modelo de dominio', () => {
    let result: AppliedFactors | null = null;
    repository.appliedFactors(ORG_ENVIA.id, { from: '2026-01-01', to: '2026-12-31' }).subscribe((r) => (result = r));
    const request = http.expectOne((r) => r.url === APPLIED_FACTORS_URL);

    expect([request.request.params.get('from'), request.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
    request.flush({ data: appliedFactorsDto() });
    expect((result as AppliedFactors | null)?.factors.length).toBe(3);
  });

  it('sin periodo (todo el historial) no envía ni from ni to', () => {
    repository.intensity(ORG_ENVIA.id).subscribe();
    repository.appliedFactors(ORG_ENVIA.id).subscribe();

    for (const url of [INTENSITY_URL, APPLIED_FACTORS_URL]) {
      const request = http.expectOne((r) => r.url === url);

      expect(request.request.params.has('from') || request.request.params.has('to')).toBeFalse();
      request.flush({ data: url === INTENSITY_URL ? intensityDto() : appliedFactorsDto() });
    }
  });
  it('report: GET …/emissions/my-emissions/report como archivo, con from, to y format=pdf, y entrega el blob con el nombre del servidor', () => {
    let file: EmissionsReportFile | null = null;

    repository.report(ORG_ENVIA.id, { from: '2026-01-01', to: '2026-12-31' }).subscribe((r) => (file = r));
    const request = http.expectOne((r) => r.url === REPORT_URL);

    expect([request.request.method, request.request.responseType]).toEqual(['GET', 'blob']);
    expect([request.request.params.get('from'), request.request.params.get('to'), request.request.params.get('format')]).toEqual(['2026-01-01', '2026-12-31', 'pdf']);
    request.flush(new Blob(['%PDF']), { headers: { 'Content-Disposition': 'attachment; filename="informe-huella-envia-2026-01-01_2026-12-31.pdf"' } });
    expect((file as EmissionsReportFile | null)?.fileName).toBe('informe-huella-envia-2026-01-01_2026-12-31.pdf');
  });

  it('report sin periodo no envía ni from ni to', () => {
    repository.report(ORG_ENVIA.id).subscribe();
    const request = http.expectOne((r) => r.url === REPORT_URL);

    expect([request.request.params.has('from'), request.request.params.has('to'), request.request.params.get('format')]).toEqual([false, false, 'pdf']);
    request.flush(new Blob(['%PDF']));
  });
});
