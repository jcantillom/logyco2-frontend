import { BatchPreviewRow, BatchSavedRow } from '../../domain/models/manual-trips';
import { GridRow, blankRow, cellProblems, displayDate, isBlank, missingOf, rowState, serverIssues, signatureOf, toTripInput } from './trip-batch.view';

const resolved = (code: string, label: string): GridRow['origin'] => ({ text: label, place: { code, label }, options: [], state: 'resolved' });

const complete = (overrides: Partial<GridRow> = {}): GridRow => ({
  ...blankRow(),
  plate: 'abc 123',
  dateText: '05/03/2026',
  origin: resolved('11001', 'Bogotá D.C., Bogotá D.C.'),
  destination: resolved('05001', 'Medellín, Antioquia'),
  cargo: '28,5',
  ...overrides,
});

const previewRow = (status: BatchPreviewRow['status']): BatchPreviewRow => ({ index: 0, clientRef: 'r', status, errorCode: null, errorMessage: null, errors: [], repeatCandidates: [], route: null, result: null, preview: null, repeatedInBatchWith: null });

describe('trip-batch.view', () => {
  it('una fila en blanco no tiene contenido; con cualquier dato, sí', () => {
    expect(isBlank(blankRow())).toBeTrue();
    expect(isBlank({ ...blankRow(), km: '3' })).toBeFalse();
  });

  it('toTripInput normaliza placa, fecha, decimales y manda los km como declarados; sin km no manda distancia', () => {
    expect(toTripInput(complete({ km: '412,3' }))).toEqual({ tripDate: '2026-03-05', plate: 'ABC123', origin: '11001', destination: '05001', distanceKm: '412.3', distanceSource: 'USER', cargoTon: '28.5' });
    expect(toTripInput(complete())?.distanceKm).toBeUndefined();
  });

  it('manda consumo y rendimiento solo con su unidad y la confirmación solo si la persona la dio', () => {
    const input = toTripInput(complete({ consumption: '30', consumptionUnit: 'GALLON', efficiency: '7,5', efficiencyUnit: 'KM_PER_GALLON', distinct: true }));

    expect(input?.consumption).toEqual({ value: '30', unit: 'GALLON' });
    expect(input?.efficiency).toEqual({ value: '7.5', unit: 'KM_PER_GALLON' });
    expect(input?.confirmDistinct).toBeTrue();
  });

  it('no inventa nada: sin municipio confirmado, sin fecha válida o con un número ilegible, no hay viaje', () => {
    expect(toTripInput(complete({ origin: { ...resolved('1', 'x'), place: null, state: 'typed' } }))).toBeNull();
    expect(toTripInput(complete({ dateText: '31/02/2026' }))).toBeNull();
    expect(toTripInput(complete({ cargo: 'mucha' }))).toBeNull();
    expect(toTripInput(complete({ plate: '' }))).toBeNull();
  });

  it('cellProblems marca fecha, números, municipios y unidades sin tocar lo que está bien', () => {
    expect(cellProblems(complete())).toEqual({});

    const problems = cellProblems(complete({ dateText: '99/99/2026', cargo: 'x', km: '1.2.3', consumption: '10', origin: { ...resolved('1', 'x'), state: 'ambiguous' }, destination: { ...resolved('1', 'x'), state: 'none' }, efficiency: '5' }));

    expect(problems.date).toBe('Use dd/mm/aaaa.');
    expect(problems.cargo).toBe('No es un número.');
    expect(problems.km).toBe('No es un número.');
    expect(problems.consumption).toBe('Elige la unidad.');
    expect(problems.efficiency).toBe('Elige la unidad.');
    expect(problems.origin).toBe('Elige cuál municipio.');
    expect(problems.destination).toBe('No está en el catálogo.');
  });

  it('missingOf dice qué falta, en palabras', () => {
    expect(missingOf(blankRow())).toEqual(['la placa', 'la fecha', 'el origen', 'el destino']);
    expect(missingOf(complete())).toEqual([]);
  });

  it('displayDate muestra dd/mm/aaaa; lo que no se entiende queda igual', () => {
    expect(displayDate('2026-03-05')).toBe('05/03/2026');
    expect(displayDate('5/3/2026')).toBe('05/03/2026');
    expect(displayDate('mañana')).toBe('mañana');
  });

  it('la firma ignora la confirmación «es otro viaje» pero cambia con cualquier dato', () => {
    const row = complete();

    expect(signatureOf({ ...row, distinct: true })).toBe(signatureOf(row));
    expect(signatureOf({ ...row, cargo: '29' })).not.toBe(signatureOf(row));
    expect(signatureOf({ ...row, plate: 'abc-123' })).toBe(signatureOf(row));
  });

  describe('rowState', () => {
    it('recorre los estados de una fila', () => {
      expect(rowState(blankRow(), undefined, false)).toBe('blank');
      expect(rowState(complete({ dateText: 'x' }), undefined, false)).toBe('invalid');
      expect(rowState(complete({ plate: '' }), undefined, false)).toBe('incomplete');
      expect(rowState(complete(), undefined, true)).toBe('checking');
      expect(rowState(complete(), previewRow('CREATED'), false)).toBe('ready');
      expect(rowState(complete(), previewRow('REPEATED'), false)).toBe('repeated');
      expect(rowState(complete(), previewRow('REJECTED'), false)).toBe('rejected');
      expect(rowState(complete({ saved: { tripRef: 'M-1', tripId: 't', kgCo2: 1, calculated: true, replayed: false } }), undefined, false)).toBe('saved');
    });

    it('mientras se revisa, una fila lista vuelve a «revisando»', () => {
      expect(rowState(complete(), previewRow('CREATED'), true)).toBe('checking');
    });

    it('lo que el servidor rechazó al guardar manda sobre la vista previa', () => {
      const rejected = { ...previewRow('REJECTED'), tripId: null, tripRef: null, replayed: false } as BatchSavedRow;

      expect(rowState(complete({ saveError: rejected }), previewRow('CREATED'), false)).toBe('rejected');
      expect(rowState(complete({ saveError: { ...rejected, status: 'REPEATED' } }), previewRow('CREATED'), false)).toBe('repeated');
    });
  });

  describe('serverIssues', () => {
    it('lleva cada error a su celda y deja la fila sin mensaje si todos tienen celda', () => {
      const issues = serverIssues({ errors: [{ field: 'items.0.trip_date', message: 'Fecha fuera de rango' }, { field: 'distance_km', message: 'Debe ser mayor que cero' }], errorCode: 'INVALID_FIELD_VALUE', errorMessage: 'Hay datos no válidos' });

      expect(issues.cells).toEqual({ date: 'Fecha fuera de rango', km: 'Debe ser mayor que cero' });
      expect(issues.row).toBeNull();
    });

    it('un código de una sola celda (placa sin registrar) va a esa celda', () => {
      const issues = serverIssues({ errors: [], errorCode: 'PLATE_NOT_REGISTERED', errorMessage: 'Ese vehículo no está registrado' });

      expect(issues.cells.plate).toBe('Ese vehículo no está registrado');
      expect(issues.row).toBeNull();
    });

    it('un error sin celda queda como mensaje de la fila', () => {
      expect(serverIssues({ errors: [], errorCode: 'ROW_FAILED', errorMessage: 'No se pudo guardar' }).row).toBe('No se pudo guardar');
      expect(serverIssues(undefined)).toEqual({ cells: {}, row: null });
    });
  });
});
