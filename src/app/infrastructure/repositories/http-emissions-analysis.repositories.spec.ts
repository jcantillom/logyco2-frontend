import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ANALYSIS_OPTIONS_URL, ANALYSIS_URL, analysisDto, optionsDto } from '../../../testing/emissions-analysis';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { EmissionsAnalysisRepository } from '../../domain/repositories/emissions-analysis.repositories';
import { analysisParams } from './http-emissions-analysis.repositories';

describe('HttpEmissionsAnalysisRepository', () => {
  let http: HttpTestingController;
  let repository: EmissionsAnalysisRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(EmissionsAnalysisRepository);
  });
  afterEach(() => http.verify());

  it('analysis: GET con periodo, filtros, comparación, by y top, y entrega el modelo de dominio', () => {
    let result: EmissionsAnalysis | null = null;

    repository.analysis(ORG_ENVIA.id, { period: { from: '2025-01-01', to: '2025-03-31' }, fuelCode: 'DIESEL_B2', configurationCode: 'C3S3', compare: 'year_ago', by: 'configuration', top: 10 }).subscribe((r) => (result = r));
    const request = http.expectOne((r) => r.url === ANALYSIS_URL);
    const p = request.request.params;

    expect(request.request.method).toBe('GET');
    expect(['from', 'to', 'fuel_code', 'configuration_code', 'compare', 'by', 'top'].map((k) => p.get(k))).toEqual(['2025-01-01', '2025-03-31', 'DIESEL_B2', 'C3S3', 'year_ago', 'configuration', '10']);
    expect(p.has('compare_from') || p.has('compare_to')).toBeFalse();
    request.flush({ data: analysisDto() });
    expect((result as EmissionsAnalysis | null)?.totals.kgCo2).toBe(3448900);
  });

  it('sin periodo ni filtros no envía from, to, fuel_code ni configuration_code', () => {
    repository.analysis(ORG_ENVIA.id, { compare: 'none', by: 'route' }).subscribe();
    const p = http.expectOne((r) => r.url === ANALYSIS_URL).request.params;

    expect(['from', 'to', 'fuel_code', 'configuration_code', 'top'].some((k) => p.has(k))).toBeFalse();
    expect(p.get('compare')).toBe('none');
  });

  it('compare=custom envía compare_from y compare_to; con otro modo se ignoran', () => {
    expect(analysisParams({ compare: 'custom', compareRange: { from: '2024-01-01', to: '2024-03-31' }, by: 'route' })).toEqual(jasmine.objectContaining({ compare_from: '2024-01-01', compare_to: '2024-03-31' }));
    expect(analysisParams({ compare: 'previous', compareRange: { from: '2024-01-01', to: '2024-03-31' }, by: 'route' })['compare_from']).toBeUndefined();
  });

  it('options: GET …/analysis/options y entrega el modelo de dominio', () => {
    let fuels: string[] = [];

    repository.options(ORG_ENVIA.id).subscribe((o) => (fuels = o.fuels.map((f) => f.code)));
    http.expectOne((r) => r.url === ANALYSIS_OPTIONS_URL).flush({ data: optionsDto() });
    expect(fuels).toEqual(['DIESEL_B2', 'NATURAL_GAS']);
  });
});
