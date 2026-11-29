import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { HttpErrorResponse } from '@angular/common/http';
import { emptyRowDto, reportPeriodsDto } from '../../../testing/reports';
import { toReportPeriods } from '../../infrastructure/mappers/reports.mappers';
import {
  PeriodChoice, NO_TRIPS_DOWNLOAD_HINT, YEAR_SPAN, choiceForPeriod, yearOptions, coverageDetail, defaultChoice, drillDownParams, fallbackFileName, isRequestProblem, normalizePlate, originText, periodRangeText, rangeProblem, reportErrorText, resolvePeriod, tkmText, undatedText, distanceText,
} from './reports.view';

const choice = (over: Partial<PeriodChoice> = {}): PeriodChoice => ({ ...defaultChoice(new Date(2026, 10, 28)), ...over });
const apiError = (status: number, code: string): AppError => toAppError(new HttpErrorResponse({ status, error: { error: { code, message: 'x' } } }));

describe('reports.view', () => {
  describe('periodo', () => {
    it('por defecto es el año en curso completo', () => {
      expect(resolvePeriod(choice())).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    });

    it('trimestre y mes dan sus fechas exactas (febrero bisiesto incluido)', () => {
      expect(resolvePeriod(choice({ kind: 'quarter', quarter: 1 }))).toEqual({ from: '2026-01-01', to: '2026-03-31' });
      expect(resolvePeriod(choice({ kind: 'quarter', quarter: 4 }))).toEqual({ from: '2026-10-01', to: '2026-12-31' });
      expect(resolvePeriod(choice({ kind: 'month', month: 2 }))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
      expect(resolvePeriod(choice({ kind: 'month', month: 2, year: 2028 }))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    });

    it('«Todo» no envía fechas (el servidor las deriva)', () => {
      expect(resolvePeriod(choice({ kind: 'all' }))).toBe('ALL');
    });

    it('un rango incompleto, invertido o fuera de 2000–2100 no se pide y dice qué corregir', () => {
      expect(resolvePeriod(choice({ kind: 'range', from: '2026-03-01', to: '2026-03-31' }))).toEqual({ from: '2026-03-01', to: '2026-03-31' });
      expect(rangeProblem(choice({ kind: 'range', from: '2026-03-01', to: '2026-03-31' }))).toBeNull();
      expect(resolvePeriod(choice({ kind: 'range', from: '', to: '' }))).toBeNull();
      expect(rangeProblem(choice({ kind: 'range', from: '', to: '' }))).toBe('Indica la fecha inicial y la final.');
      expect(rangeProblem(choice({ kind: 'range', from: '2026-04-01', to: '2026-03-01' }))).toBe('La fecha inicial no puede ser posterior a la final.');
      expect(rangeProblem(choice({ kind: 'range', from: '1999-01-01', to: '2026-03-01' }))).toBe('Las fechas deben estar entre 2000 y 2100.');
      expect(rangeProblem(choice())).toBeNull();
    });

    it('la placa se normaliza como la espera el servidor', () => {
      expect(normalizePlate(' abc-123 ')).toBe('ABC123');
    });
  });

  describe('cifras', () => {
    it('kg CO₂/t·km solo se muestra si el servidor lo calculó con viajes que traen distancia y carga; si no, «—»', () => {
      expect(tkmText({ kgCo2PerTkm: 0.06, tkmTrips: 8 })).toBe('0,06');
      expect(tkmText({ kgCo2PerTkm: 0.06123, tkmTrips: 8 })).toBe('0,0612');
      expect(tkmText({ kgCo2PerTkm: null, tkmTrips: 0 })).toBe('—');
      expect(tkmText({ kgCo2PerTkm: 0, tkmTrips: 0 })).toBe('—');
    });

    it('la distancia es parcial: sin viajes que la traigan se dice «—» (no 0)', () => {
      expect(distanceText({ distanceKm: 4200.5, tripsWithDistance: 9 })).toBe('4.201');
      expect(distanceText({ distanceKm: 0, tripsWithDistance: 0 })).toBe('—');
    });

    it('la cobertura explica lo que no suma, sin decir nada si no hay nada', () => {
      expect(coverageDetail(toReportPeriods(reportPeriodsDto()).rows[1])).toBe('No suman: 2 por completar, 1 con inconsistencias, 1 retenidos, 1 anulados.');
      expect(coverageDetail(toReportPeriods(reportPeriodsDto({ rows: [emptyRowDto()] })).rows[0])).toBe('');
    });

    it('el origen del dato se dice en texto, con solo los cubos con peso', () => {
      const m = toReportPeriods(reportPeriodsDto()).rows[1];

      expect(originText(m)).toBe('Consumo real 60,0 %, Rendimiento declarado 20,0 %, Rendimiento medido 13,3 %, Estimado por referencia 6,7 %');
      expect(originText(toReportPeriods(reportPeriodsDto({ rows: [emptyRowDto()] })).rows[0])).toBe('Sin emisiones contabilizadas');
    });

    it('los viajes sin fecha se dicen en singular o plural', () => {
      expect(undatedText(3)).toBe('3 viajes sin fecha no se asignan a ningún periodo.');
      expect(undatedText(1)).toBe('1 viaje sin fecha no se asigna a ningún periodo.');
    });

    it('el subtítulo de la gráfica dice el rango en es-CO, o nada si el servidor no lo dio', () => {
      expect(periodRangeText({ from: '2026-01-15', to: '2026-04-30' })).toBe('15 ene 2026 – 30 abr 2026');
      expect(periodRangeText({ from: '2026-03-01', to: '2026-03-01' })).toBe('1 mar 2026');
      expect(periodRangeText({ from: null, to: null })).toBe('');
      expect(periodRangeText(undefined)).toBe('');
    });
  });

  describe('«Ver viajes»', () => {
    it('lleva el inicio y el fin de la fila como from/to y los filtros que Viajes entiende', () => {
      expect(drillDownParams('2026-03-01', '2026-03-31', { granularity: 'month', fuel: 'DIESEL', importFileId: 'imp-1', plate: 'ABC123', vehicleConfiguration: 'C2S3' })).toEqual({
        from: '2026-03-01', to: '2026-03-31', fuel: 'DIESEL', import_file_id: 'imp-1', q: 'ABC123',
      });
    });

    it('un grupo por combustible suma su combustible; sin filtros solo van las fechas', () => {
      expect(drillDownParams('2026-03-01', '2026-03-31', { granularity: 'month' }, 'GASOLINE')['fuel']).toBe('GASOLINE');
      expect(drillDownParams('2026-03-01', '2026-03-31', null)).toEqual({ from: '2026-03-01', to: '2026-03-31', fuel: null, import_file_id: null, q: null });
    });

    it('la configuración del vehículo no viaja (Viajes no la filtra)', () => {
      expect(Object.keys(drillDownParams('2026-03-01', '2026-03-31', { granularity: 'month', vehicleConfiguration: 'C2S3' }))).not.toContain('vehicle_configuration');
    });
  });

  describe('errores', () => {
    it('los códigos del catálogo redactados para otros flujos se dicen con el vocabulario de Reportes', () => {
      expect(reportErrorText(apiError(422, 'GRANULARITY_TOO_FINE'), 'x')).toBe('Reduce el rango o elige una granularidad mayor.');
      expect(reportErrorText(apiError(422, 'ROWS_TOO_MANY'), 'x')).toContain('demasiadas filas');
      expect(reportErrorText(apiError(422, 'EXPORT_TOO_LARGE'), 'x')).toContain('demasiadas filas');
      expect(reportErrorText(apiError(422, 'EXPORT_TOO_LARGE'), 'x')).not.toContain('viajes');
      expect(reportErrorText(apiError(429, 'EXPORT_BUSY'), 'x')).toBe('Hay otra descarga en curso. Inténtalo de nuevo en unos segundos.');
      expect(reportErrorText(apiError(404, 'IMPORT_NOT_FOUND'), 'x')).toContain('carga elegida');
      expect(reportErrorText(apiError(422, 'INVALID_PERIOD'), 'x')).toContain('2000 y 2100');
      expect(reportErrorText(apiError(422, 'INVALID_PLATE'), 'x')).toContain('ABC123');
      expect(reportErrorText(apiError(422, 'INVALID_GROUP_BY'), 'x')).toContain('Combustible');
    });

    it('un 403 o un código sin mensaje propio usan el catálogo; sin error, el texto de respaldo', () => {
      expect(reportErrorText(apiError(403, 'FORBIDDEN'), 'x')).toBe('Tu rol no tiene permiso para esta acción.');
      expect(reportErrorText(null, 'respaldo')).toBe('respaldo');
      expect(reportErrorText(apiError(500, 'INTERNAL_ERROR'), 'respaldo')).not.toBe('');
    });

    it('lo que la persona debe cambiar no se reintenta; un fallo de red o 5xx sí', () => {
      expect(isRequestProblem(apiError(422, 'GRANULARITY_TOO_FINE'))).toBeTrue();
      expect(isRequestProblem(apiError(404, 'IMPORT_NOT_FOUND'))).toBeTrue();
      expect(isRequestProblem(apiError(429, 'EXPORT_BUSY'))).toBeFalse();
      expect(isRequestProblem(apiError(500, 'INTERNAL_ERROR'))).toBeFalse();
      expect(isRequestProblem(null)).toBeFalse();
    });
  });

  describe('nombre del archivo de respaldo', () => {
    it('usa el patrón del servidor con la granularidad en femenino y las fechas del periodo', () => {
      expect(fallbackFileName('month', { from: '2026-01-01', to: '2026-12-31' }, 'xlsx')).toBe('emisiones-mensual_20260101_20261231.xlsx');
      expect(fallbackFileName('day', { from: '2026-03-01', to: '2026-03-31' }, 'csv')).toBe('emisiones-diaria_20260301_20260331.csv');
      expect(fallbackFileName('quarter', { from: '2026-01-01', to: '2026-03-31' }, 'csv')).toBe('emisiones-trimestral_20260101_20260331.csv');
    });

    it('sin periodo conocido no inventa fechas', () => {
      expect(fallbackFileName('month', { from: null, to: null }, 'xlsx')).toBeNull();
      expect(fallbackFileName('month', undefined, 'xlsx')).toBeNull();
    });
  });

  describe('periodo inicial y años que se ofrecen', () => {
    const today = new Date(2026, 10, 28);

    it('el último periodo con datos dentro de un año calendario abre ese año; si cruza años (o es futuro) abre como rango exacto', () => {
      expect(choiceForPeriod({ from: '2025-01-01', to: '2025-12-31' }, today)).toEqual(jasmine.objectContaining({ kind: 'year', year: 2025 }));
      expect(choiceForPeriod({ from: '2025-03-01', to: '2025-09-30' }, today)).toEqual(jasmine.objectContaining({ kind: 'year', year: 2025 }));
      expect(choiceForPeriod({ from: '2025-06-01', to: '2026-02-28' }, today)).toEqual(jasmine.objectContaining({ kind: 'range', from: '2025-06-01', to: '2026-02-28' }));
      expect(choiceForPeriod({ from: '2027-01-01', to: '2027-12-31' }, today).kind).toBe('range');
    });

    it('los años van del primer año con datos al actual, el más reciente primero', () => {
      expect(yearOptions(2026, 2024)).toEqual([2026, 2025, 2024]);
      expect(yearOptions(2026, 2026)).toEqual([2026]);
      expect(yearOptions(2026, null)).toEqual([2026]);
      expect(yearOptions(2026, 2030)).toEqual([2026]);
    });

    it('si no se pudo saber el primer año, se ofrecen los últimos años (de mayor a menor)', () => {
      const years = yearOptions(2026, null, false);

      expect(years.length).toBe(YEAR_SPAN);
      expect(years[0]).toBe(2026);
      expect(years).toEqual([...years].sort((a, b) => b - a));
    });

    it('el aviso de descarga sin viajes es corto y en tuteo', () => {
      expect(NO_TRIPS_DOWNLOAD_HINT).toBe('No hay viajes en este rango para descargar');
    });
  });
});
