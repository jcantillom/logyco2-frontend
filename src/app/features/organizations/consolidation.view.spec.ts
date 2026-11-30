import { activeLinkDto, reconciliationLinkDto } from '../../../testing/reconciliation';
import { toReconciliationLink } from '../../infrastructure/mappers/reconciliation.mappers';
import { ConsolidatedDeclaration, ConsolidatedOperation, ConsolidationExcluded } from '../../domain/models/reconciliation';
import { COVERAGE_NOTE, WHY_NOT_SUM, consentGuidance, coveragePctText, declarationText, excludedItems, independentLabel, listedText, monthBars, operationStateLabel, periodText, selectedText } from './consolidation.view';

const declaration = (overrides: Partial<ConsolidatedDeclaration> = {}): ConsolidatedDeclaration => ({ side: 'A', organizationName: 'ENVIA', mine: true, tripId: null, importFileId: null, rowNumber: null, kgCo2: 300, ...overrides });
const operation = (overrides: Partial<ConsolidatedOperation> = {}): ConsolidatedOperation => ({
  operationId: 'op',
  tripDate: '2026-10-14',
  state: 'CONFIRMED',
  singleDeclaration: false,
  kgCo2: 300,
  selectedSide: null,
  declarations: [declaration(), declaration({ side: 'B', organizationName: 'Transportadora B', mine: false })],
  ...overrides,
});
const nothing: ConsolidationExcluded = {
  possiblePending: [],
  possiblePendingPairs: 0,
  conflictsWithoutSelection: [],
  conflictsWithoutSelectionOperations: 0,
  operationsWithoutInventoryDeclaration: 0,
  pairsWithMissingSide: 0,
  operationsSingleDeclaration: 0,
};

describe('consolidation.view', () => {
  describe('consentGuidance', () => {
    it('dice quién debe activar compartir resultados: tu empresa, la otra o ambas', () => {
      const mine = toReconciliationLink(activeLinkDto(false, { my_consent: { matching_enabled: true, share_results: false }, counterpart_consent: { matching_enabled: true, share_results: true } }));
      const theirs = toReconciliationLink(activeLinkDto(false, { my_consent: { matching_enabled: true, share_results: true }, counterpart_consent: { matching_enabled: true, share_results: false } }));
      const both = toReconciliationLink(activeLinkDto(false, { my_consent: { matching_enabled: true, share_results: false }, counterpart_consent: { matching_enabled: true, share_results: false } }));

      expect(consentGuidance(mine).join(' ')).toContain('Tu empresa aún no comparte sus resultados');
      expect(consentGuidance(mine).join(' ')).toContain('«Compartir los resultados de mis viajes para conciliarlos»');
      expect(consentGuidance(theirs)).toEqual(['Transportadora B aún no comparte sus resultados. Solo su administrador puede activarlo; tu empresa no puede hacerlo por ella.']);
      expect(consentGuidance(both).length).toBe(2);
    });

    it('si tu empresa ni siquiera permite buscar, pide primero buscar y luego compartir', () => {
      const link = toReconciliationLink(reconciliationLinkDto());

      expect(consentGuidance(link)[0]).toContain('primero buscar y luego compartir');
    });

    it('con el vínculo finalizado explica que ya no se comparten resultados y no manda a activar nada', () => {
      const ended = toReconciliationLink(reconciliationLinkDto({ status: 'ENDED' }));

      expect(consentGuidance(ended)).toEqual([jasmine.stringContaining('El vínculo finalizó y los resultados ya no se comparten')]);
    });

    it('sin nada pendiente no hay guía', () => {
      expect(consentGuidance(toReconciliationLink(activeLinkDto(true)))).toEqual([]);
    });
  });

  it('la explicación nombra el doble conteo y los dos alcances, sin afirmar un reparto por alcance', () => {
    const all = WHY_NOT_SUM.join(' ');

    expect(all).toContain('se contaría dos veces');
    expect(all).toContain('Alcance 1');
    expect(all).toContain('Alcance 3');
    expect(all).toContain('el consolidado no se reparte por alcance');
  });

  it('la cobertura es por operaciones y nunca por emisiones; sin operaciones por conciliar el porcentaje es «—»', () => {
    expect(COVERAGE_NOTE).toContain('no es el porcentaje de emisiones');
    expect(coveragePctText(null)).toBe('—');
    expect(coveragePctText(66.67)).toBe('66,7 %');
  });

  it('las declaraciones: la propia lleva su fila; la de la otra empresa solo lado, nombre y kg aunque lleguen identificadores', () => {
    expect(declarationText(declaration({ rowNumber: 14, tripId: 't-1', importFileId: 'i-1' }))).toBe('Tu empresa · lado A · 300 kg CO₂ · fila 14 de tu archivo');

    const other = declarationText(declaration({ side: 'B', organizationName: 'Transportadora B', mine: false, rowNumber: 99, tripId: 'secret-trip', importFileId: 'secret-file', kgCo2: 1234.5 }));

    expect(other).toBe('Transportadora B · lado B · 1.234,5 kg CO₂');
    expect(other).not.toMatch(/secret|fila|99/);
  });

  it('rotula el estado de la operación y qué declaración quedó vigente en un conflicto resuelto', () => {
    expect(operationStateLabel(operation())).toBe('Confirmada');
    expect(operationStateLabel(operation({ singleDeclaration: true }))).toBe('Confirmada · una declaración');
    expect(operationStateLabel(operation({ state: 'CONFLICT_RESOLVED' }))).toBe('Conflicto resuelto');
    expect(selectedText(operation())).toBeNull();
    expect(selectedText(operation({ state: 'CONFLICT_RESOLVED', selectedSide: 'B' }))).toBe('Quedó vigente la declaración de Transportadora B.');
    expect(selectedText(operation({ state: 'CONFLICT_RESOLVED', selectedSide: 'A' }))).toBe('Quedó vigente la declaración de tu empresa.');
  });

  it('periodText y los nombres de cada empresa', () => {
    const scope = { organizations: [], periodFrom: '2026-01-01', periodTo: '2026-12-31', method: 'UNA_CONTRIBUCION_POR_OPERACION_FISICA', linkStatus: 'ACTIVE' } as const;

    expect(periodText(scope)).toBe('2026-01-01 a 2026-12-31');
    expect(periodText({ ...scope, periodFrom: null, periodTo: null })).toBe('Todo el historial');
    expect(independentLabel({ organizationId: 'me', name: 'ENVIA' }, 'me')).toBe('Independientes de tu empresa');
    expect(independentLabel({ organizationId: 'x', name: 'Transportadora B' }, 'me')).toBe('Independientes de Transportadora B');
  });

  it('las barras por mes llevan el mes legible y el valor del servidor tal cual', () => {
    const bars = monthBars([{ month: '2026-09', kgCo2: 900.5 }]);

    expect(bars[0].value).toBe(900.5);
    expect(bars[0].label).toMatch(/sep/i);
  });

  it('avisa cuando el listado (200) es menor que las operaciones que cuentan en el total', () => {
    expect(listedText(200, 350)).toBe('Se listan las primeras 200 operaciones por fecha, de 350 que cuentan en el total.');
    expect(listedText(2, 2)).toBeNull();
  });

  describe('excludedItems', () => {
    it('sin nada excluido no hay renglones', () => {
      expect(excludedItems(nothing, 'me')).toEqual([]);
    });

    it('arma un renglón por cada tipo con algo, con lo declarado por cada empresa por separado', () => {
      const items = excludedItems(
        {
          possiblePending: [{ organizationId: 'me', name: 'ENVIA', trips: 3, kgCo2: 120 }, { organizationId: 'b', name: 'Transportadora B', trips: 1, kgCo2: 150.5 }],
          possiblePendingPairs: 3,
          conflictsWithoutSelection: [{ organizationId: 'me', name: 'ENVIA', trips: 1, kgCo2: 80 }, { organizationId: 'b', name: 'Transportadora B', trips: 1, kgCo2: 95 }],
          conflictsWithoutSelectionOperations: 1,
          operationsWithoutInventoryDeclaration: 2,
          pairsWithMissingSide: 1,
          operationsSingleDeclaration: 1,
        },
        'me',
      );

      expect(items.map((item) => item.key)).toEqual(['pending', 'conflicts', 'no-declaration', 'missing-side', 'single']);
      expect(items[0].title).toBe('3 pares pendientes de confirmar');
      expect(items[0].byCompany).toEqual([{ who: 'Tu empresa', text: '3 viajes · 120 kg CO₂' }, { who: 'Transportadora B', text: '1 viaje · 150,5 kg CO₂' }]);
      expect(items[1].byCompany).toEqual([{ who: 'Tu empresa', text: '1 viaje · 80 kg CO₂' }, { who: 'Transportadora B', text: '1 viaje · 95 kg CO₂' }]);
      expect(items.filter((item) => item.review).map((item) => item.key)).toEqual(['pending', 'conflicts', 'missing-side']);
    });
  });
});
