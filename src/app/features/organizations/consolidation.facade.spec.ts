import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { RECONCILIATION_URL, REL_ID, activeLinkDto, consolidationDto, reconciliationLinkDto } from '../../../testing/reconciliation';
import { switchCompany } from '../../../testing/switch-company';
import { SessionStore } from '../../core/auth/session.store';
import { ConsolidationFacade } from './consolidation.facade';

const URL = `${RECONCILIATION_URL}/consolidation`;

describe('ConsolidationFacade', () => {
  let http: HttpTestingController;
  let facade: ConsolidationFacade;

  const loadLinks = (links: object[]): void => {
    facade.loadLinks();
    http.expectOne(`${RECONCILIATION_URL}/links`).flush({ data: links });
    facade.sync();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(ConsolidationFacade);
  });
  afterEach(() => http.verify());

  it('con un vínculo que comparte resultados pide su consolidado sin periodo (todo el historial) y lo entrega tal como llega', () => {
    loadLinks([activeLinkDto(true)]);
    const request = http.expectOne((r) => r.url === URL);

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('relationship_id')).toBe(REL_ID);
    expect(request.request.params.has('from')).toBeFalse();
    expect(request.request.params.has('to')).toBeFalse();

    // El servidor manda un total que no es la suma de sus partes: el cliente lo muestra, no lo recalcula.
    request.flush({ data: consolidationDto({ totals: { kg_co2: 9999.9, independent_kg_co2: 1, operations_kg_co2: 2, operations_counted: 2, partial: false } }) });
    expect(facade.consolidation.data()?.totals.kgCo2).toBe(9999.9);
  });

  it('no pide nada si el vínculo no comparte resultados: el servidor respondería 403 CONSENT_REQUIRED', () => {
    loadLinks([activeLinkDto(false)]);

    expect(facade.relationshipId()).toBe(REL_ID);
    expect(facade.consolidation.status()).toBe('idle');
    http.expectNone((r) => r.url === URL);
  });

  it('elige primero el vínculo que comparte resultados y respeta uno ya elegido que sigue existiendo', () => {
    const sharing = activeLinkDto(true, { relationship_id: 'rel-2', counterpart: { id: 'org-c', name: 'Otra' } });

    loadLinks([reconciliationLinkDto(), sharing]);
    http.expectOne((r) => r.url === URL).flush({ data: consolidationDto() });
    expect(facade.relationshipId()).toBe('rel-2');

    facade.selectLink(REL_ID);
    facade.sync();
    expect(facade.relationshipId()).toBe(REL_ID);
    http.expectNone((r) => r.url === URL);
  });

  it('los vínculos vigentes van antes que los finalizados', () => {
    loadLinks([reconciliationLinkDto({ status: 'ENDED', relationship_id: 'old' }), reconciliationLinkDto()]);

    expect(facade.links().map((l) => l.relationshipId)).toEqual([REL_ID, 'old']);
  });

  it('cambiar el periodo vuelve a pedir con from y to; un rango a mano incompleto no pide nada', () => {
    loadLinks([activeLinkDto(true)]);
    http.expectOne((r) => r.url === URL).flush({ data: consolidationDto() });

    facade.selectPreset('previous-year');
    const request = http.expectOne((r) => r.url === URL);

    expect(request.request.params.get('from')).toMatch(/^\d{4}-01-01$/);
    expect(request.request.params.get('to')).toMatch(/^\d{4}-12-31$/);
    request.flush({ data: consolidationDto() });

    facade.selectPreset('custom');
    expect(facade.customInvalid()).toBeTrue();
    http.expectNone((r) => r.url === URL);

    facade.setCustomRange('2026-02-01', '2026-03-31');
    const custom = http.expectOne((r) => r.url === URL);

    expect(custom.request.params.get('from')).toBe('2026-02-01');
    expect(custom.request.params.get('to')).toBe('2026-03-31');
    custom.flush({ data: consolidationDto() });
  });

  it('un 403 CONSENT_REQUIRED queda como error con su código para que la pantalla guíe', () => {
    loadLinks([activeLinkDto(true)]);
    http.expectOne((r) => r.url === URL).flush({ error: { code: 'CONSENT_REQUIRED', message: 'x' } }, { status: 403, statusText: 'Forbidden' });

    expect(facade.consolidation.status()).toBe('error');
    expect(facade.consolidation.error()?.code).toBe('CONSENT_REQUIRED');
  });

  it('sin vínculos no hay vínculo elegido ni consolidado', () => {
    loadLinks([]);

    expect(facade.relationshipId()).toBeNull();
    expect(facade.consolidation.status()).toBe('idle');
  });

  it('cambiar de empresa descarta vínculo, periodo y consolidado', () => {
    loadLinks([activeLinkDto(true)]);
    http.expectOne((r) => r.url === URL).flush({ data: consolidationDto() });
    facade.selectPreset('month');
    http.expectOne((r) => r.url === URL).flush({ data: consolidationDto() });

    switchCompany(ORG_COORDINADORA.id);

    expect(facade.relationshipId()).toBeNull();
    expect(facade.preset()).toBe('all');
    expect(facade.consolidation.data()).toBeNull();
  });
});
