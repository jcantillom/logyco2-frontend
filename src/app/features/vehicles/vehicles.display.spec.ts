import { FreightVehicle } from '../../domain/models/emissions';
import { isUnrecognizedConfiguration, vehicleTypeLabel, vehicleTypeText } from './vehicles.display';

describe('vehicleTypeText (presentación del tipo libre)', () => {
  const cases: readonly [string | null | undefined, string][] = [
    ['TRACTOCAMION DE DOS EJES CON SEMIRREMOLQUE DE DOS EJES', 'Tractocamión de dos ejes con semirremolque de dos ejes'],
    ['CAMIONETA', 'Camioneta'],
    ['CAMION', 'Camión'],
    ['CAMIÓN RÍGIDO', 'Camión rígido'],
    ['CAMION RIGIDO DE DOS EJES', 'Camión rígido de dos ejes'],
    ['FURGON', 'Furgón'],
    ['PLANCHON', 'Planchón'],
    ['GRUA', 'Grúa'],
    ['MINIBUS', 'Minibús'],
    ['TRAILER', 'Tráiler'],
    ['  CAMIONETA   DOBLE   CABINA  ', 'Camioneta doble cabina'],
    ['TRACTOCAMION 6X4', 'Tractocamión 6X4'],
    ['C2S1', 'C2S1'],
    ['Camión', 'Camión'],
    ['  Camión   sencillo ', 'Camión sencillo'],
    ['camion sencillo', 'camion sencillo'], // minúsculas: ya no «grita», se respeta tal cual
    ['Tractocamión DE DOS EJES', 'Tractocamión DE DOS EJES'], // mixto: se respeta
    ['', '—'],
    ['   ', '—'],
    [null, '—'],
    [undefined, '—'],
    ['123', '123'], // sin letras no se toca
  ];

  cases.forEach(([raw, shown]) => {
    it(`${JSON.stringify(raw)} → ${JSON.stringify(shown)}`, () => {
      expect(vehicleTypeText(raw)).toBe(shown);
    });
  });

  it('es idempotente sobre su propio resultado', () => {
    const once = vehicleTypeText('TRACTOCAMION DE DOS EJES');

    expect(vehicleTypeText(once)).toBe(once);
  });
});

describe('vehicleTypeLabel (catálogo o texto libre)', () => {
  const catalog = [{ code: 'C2', name: 'Camión rígido de dos ejes' }] as unknown as readonly FreightVehicle[];

  it('con la configuración conocida muestra el nombre del catálogo', () => {
    expect(vehicleTypeLabel({ configurationCode: 'C2', configurationRecognized: true, vehicleType: 'CAMION' }, catalog)).toBe('Camión rígido de dos ejes');
  });

  it('si la configuración no está reconocida usa el texto libre normalizado', () => {
    expect(vehicleTypeLabel({ configurationCode: 'C2', configurationRecognized: false, vehicleType: 'CAMION' }, catalog)).toBe('Camión');
  });

  it('si el catálogo aún no llegó o no contiene el código usa el texto libre', () => {
    expect(vehicleTypeLabel({ configurationCode: 'C2', configurationRecognized: true, vehicleType: 'CAMION' }, undefined)).toBe('Camión');
    expect(vehicleTypeLabel({ configurationCode: 'Z9', configurationRecognized: true, vehicleType: null }, catalog)).toBe('—');
  });

  it('sin configuración no inventa nada', () => {
    expect(vehicleTypeLabel({ configurationCode: null, configurationRecognized: false, vehicleType: 'CAMIONETA' }, catalog)).toBe('Camioneta');
  });
});

describe('isUnrecognizedConfiguration', () => {
  it('solo cuando hay código y no está en el catálogo', () => {
    expect(isUnrecognizedConfiguration({ configurationCode: 'C1', configurationRecognized: false })).toBeTrue();
    expect(isUnrecognizedConfiguration({ configurationCode: 'C1', configurationRecognized: true })).toBeFalse();
    expect(isUnrecognizedConfiguration({ configurationCode: null, configurationRecognized: false })).toBeFalse();
  });
});
