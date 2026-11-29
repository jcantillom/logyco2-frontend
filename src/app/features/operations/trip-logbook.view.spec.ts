import { toTripPreview } from '../../infrastructure/mappers/manual-trips.mappers';
import { tripPreviewDto } from '../../../testing/manual-trips';
import { QUALITY_TONE, canRepeat, co2Display, distanceRequired, lastTripLabel, missingActions, shortDay, todayIso } from './trip-logbook.view';

describe('trip-logbook.view', () => {
  it('todayIso da la fecha local con ceros, no la UTC', () => {
    expect(todayIso(new Date(2026, 2, 5, 23, 59))).toBe('2026-03-05');
  });

  it('shortDay da «15 mar» y nada si no hay fecha', () => {
    expect(shortDay('2026-03-15')).toBe('15 mar');
    expect(shortDay(null)).toBe('');
  });

  it('co2Display muestra kg y toneladas del valor del servidor; sin valor, nada', () => {
    expect(co2Display(128.4)).toEqual({ kg: '128,4', tons: '0,128' });
    expect(co2Display(null)).toBeNull();
  });

  it('la calidad tiene un tono por código', () => {
    expect(QUALITY_TONE).toEqual({ HIGH: 'ok', MEDIUM: 'info', REFERENCE: 'warn', INCOMPLETE: 'muted' });
  });

  it('el último viaje solo se repite si sus dos lugares tienen código', () => {
    const last = { tripDate: '2026-03-15', origin: { code: '76892', label: 'Yumbo' }, destination: { code: '76147', label: 'Cartago' }, cargoTon: null, distanceKm: null, kgCo2: null };

    expect(canRepeat(last)).toBeTrue();
    expect(canRepeat({ ...last, destination: { code: null, label: 'Cartago' } })).toBeFalse();
    expect(canRepeat(null)).toBeFalse();
    expect(lastTripLabel(last)).toBe('Yumbo → Cartago · 15 mar');
  });

  const pending = (extra = {}) =>
    toTripPreview(
      tripPreviewDto({
        result: { status: 'PENDING', reason: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', reason_label: 'Falta la distancia', method_label: null, kg_co2: null, counted: false, counted_note: null, completable: true, missing_fields: ['distance_km'] },
        missing: [{ code: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', message: 'Falta la distancia: el viaje es dentro del mismo municipio.' }],
        ...extra,
      }),
    );

  it('la distancia es necesaria en un viaje dentro del municipio o con la ruta pendiente, y no en uno calculado', () => {
    expect(distanceRequired(pending())).toBeTrue();
    expect(distanceRequired(toTripPreview(tripPreviewDto({ pending_route: true })))).toBeTrue();
    expect(distanceRequired(toTripPreview(tripPreviewDto()))).toBeFalse();
    expect(distanceRequired(null)).toBeFalse();
  });

  it('cada «Falta…» de distancia lleva a su campo con la acción exacta; uno de consumo lleva al consumo; lo demás solo se explica', () => {
    expect(missingActions(pending())).toEqual([{ message: 'Falta la distancia: el viaje es dentro del mismo municipio.', fieldId: 'lb-distance', actionLabel: 'Escribir los km' }]);

    const energy = toTripPreview(
      tripPreviewDto({
        result: { status: 'PENDING', reason: 'MISSING_ENERGY', reason_label: 'Falta el rendimiento', method_label: null, kg_co2: null, counted: false, counted_note: null, completable: true, missing_fields: ['efficiency.value'] },
        missing: [{ code: 'MISSING_ENERGY', message: 'Falta el rendimiento' }],
      }),
    );

    expect(missingActions(energy)[0]).toEqual(jasmine.objectContaining({ fieldId: 'lb-value', actionLabel: 'Escribir el consumo' }));
    expect(missingActions(toTripPreview(tripPreviewDto({ missing: [{ code: 'OTHER', message: 'Algo' }] })))[0]).toEqual({ message: 'Algo', fieldId: null, actionLabel: null });
  });
});
