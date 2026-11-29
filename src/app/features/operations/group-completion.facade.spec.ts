import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { COMPLETIONS_URL, groupsBody, municipalityApplyDto, municipalityGroupDto, municipalityPreviewDto, vehicleCompletionDto, vehicleGroupDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { vehicleDetailDto, VEHICLES_ORG_URL } from '../../../testing/vehicles';
import { SessionStore } from '../../core/auth/session.store';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { CompletionGroup } from '../../domain/models/completion-groups';
import { toCompletionGroup } from '../../infrastructure/mappers/operations.mappers';
import { GroupCompletionFacade } from './group-completion.facade';
import { OperationsFacade } from './operations.facade';
import { switchCompany } from '../../../testing/switch-company';

describe('GroupCompletionFacade', () => {
  let http: HttpTestingController;
  let facade: GroupCompletionFacade;
  let ops: OperationsFacade;
  const groups = (): TestRequest => http.expectOne((r) => r.url === `${COMPLETIONS_URL}/groups`);
  const preview = (): TestRequest => http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`);
  const apply = (): TestRequest => http.expectOne(`${COMPLETIONS_URL}/municipality-distance/apply`);
  const vehicle = (): TestRequest => http.expectOne(`${COMPLETIONS_URL}/vehicle`);
  const page = (codes: readonly string[], meta = {}) => groupsBody(codes.map((c) => municipalityGroupDto(c)), meta);
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
  /** Lo que `reload` de la lista de viajes pide (lista y conteos): no es lo que se prueba aquí. */
  const dropTripRequests = (): void => void http.match((r) => r.url.includes('/operations/trips')).forEach((r) => r.flush({ data: [], meta: {} }));

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles), membership(ORG_COORDINADORA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(GroupCompletionFacade);
    ops = TestBed.inject(OperationsFacade);
  }

  /** Abre el módulo y atiende la primera página. */
  function opened(codes: readonly string[] = ['00001', '00002']): void {
    facade.show();
    groups().flush(page(codes));
  }

  /** Revisa lo escrito y atiende la vista previa. */
  function reviewed(): void {
    facade.requestPreview();
    preview().flush({ data: municipalityPreviewDto() });
  }

  beforeEach(() => setup());
  afterEach(() => {
    dropTripRequests();
    http.verify();
  });

  describe('abrir', () => {
    it('pide la primera página de municipios con 8 filas y ningún campo trae un valor', () => {
      facade.show();
      const request = groups();

      expect(request.request.params.get('kind')).toBe('municipality');
      expect(request.request.params.get('page')).toBe('1');
      expect(request.request.params.get('page_size')).toBe('8');
      request.flush(page(['00001', '00002']));

      expect(facade.open()).toBeTrue();
      expect(facade.draftOf('00001')).toBe('');
      expect(facade.filled()).toEqual([]);
      expect(facade.canPreview()).toBeFalse();
    });

    it('sin el permiso de cargar datos no abre y no pide nada', () => {
      TestBed.resetTestingModule();
      setup(['ORG_VIEWER']);

      facade.show();

      expect(facade.open()).toBeFalse();
      expect(facade.canComplete()).toBeFalse();
    });

    it('lee ?group= de la URL solo en «Por completar»', () => {
      facade.restore(new URLSearchParams('view=all&group=municipality'));
      expect(facade.open()).toBeFalse();
      facade.restore(new URLSearchParams('view=pending&group=vehicle'));
      expect(facade.kind()).toBe('vehicle');
      facade.restore(new URLSearchParams('view=pending&group=otro'));
      expect(facade.kind()).toBe('vehicle');
    });

    it('un error de la lista se dice y «Reintentar» la vuelve a pedir', () => {
      facade.show();
      groups().flush({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500, statusText: 'Error' });
      expect(facade.groups.status()).toBe('error');

      facade.load();
      groups().flush(page(['00001']));
      expect(facade.groups.status()).toBe('ready');
    });
  });

  describe('borradores entre páginas', () => {
    it('lo escrito en la página 1 se conserva al ir a la 2 y se envía junto con lo de la 2', () => {
      opened();
      facade.setDraft('00001', '12,5');
      facade.setPage(2);
      groups().flush(page(['00009'], { page: 2 }));
      facade.setDraft('00009', '30');

      expect(facade.draftOf('00001')).toBe('12,5');
      expect(facade.filled()).toEqual([{ municipalityCode: '00001', distanceKm: '12.5' }, { municipalityCode: '00009', distanceKm: '30' }]);

      facade.requestPreview();
      expect(preview().request.body).toEqual({ municipalities: [{ municipality_code: '00001', distance_km: '12.5' }, { municipality_code: '00009', distance_km: '30' }] });
    });

    it('no pasa de la última página ni de la primera', () => {
      opened();
      facade.setPage(0);
      facade.setPage(4);
      http.expectNone((r) => r.url === `${COMPLETIONS_URL}/groups`);
      expect(facade.page()).toBe(1);
    });

    it('«Limpiar» borra lo escrito en todas las páginas', () => {
      opened();
      facade.setDraft('00001', '10');
      facade.setDraft('00009', '20');
      facade.clearDrafts();

      expect(facade.drafts().size).toBe(0);
      expect(facade.filled()).toEqual([]);
    });
  });

  describe('validación de lo escrito', () => {
    beforeEach(() => opened());

    it('cero, negativo, texto y más del tope del servidor (500) se marcan en la fila y bloquean la vista previa', () => {
      facade.setDraft('00001', '0');
      expect(facade.problems()['00001']).toBe('Debe ser mayor que 0.');
      facade.setDraft('00001', '501');
      expect(facade.problems()['00001']).toBe('No puede superar 500 km.');
      facade.setDraft('00001', 'abc');
      expect(facade.problems()['00001']).toBe('Escribe un número, con coma o punto decimal.');
      expect(facade.canPreview()).toBeFalse();

      facade.setDraft('00001', '500');
      expect(facade.problems()['00001']).toBeUndefined();
      expect(facade.canPreview()).toBeTrue();
    });

    it('acepta coma decimal y la envía con punto', () => {
      facade.setDraft('00001', '12,5');
      expect(facade.filled()).toEqual([{ municipalityCode: '00001', distanceKm: '12.5' }]);
    });

    it('un campo borrado deja de contar', () => {
      facade.setDraft('00001', '10');
      facade.setDraft('00001', '');
      expect(facade.filled()).toEqual([]);
    });
  });

  describe('vista previa y aplicar (dos pasos con token)', () => {
    beforeEach(() => opened());

    it('la vista previa no escribe; aplicar envía lo mismo que se revisó más el token y refresca grupos y conteos', () => {
      facade.setDraft('00001', '12,5');
      reviewed();

      expect(facade.preview()!.totals.affected).toBe(100);
      expect(facade.preview()!.totals.expectedKgCo2).toBe(81250);
      expect(facade.rowPreview('00001')!.wouldRemainPending).toBe(10);
      expect(facade.canApply()).toBeTrue();

      facade.apply();
      const request = apply();

      expect(request.request.body).toEqual({ municipalities: [{ municipality_code: '00001', distance_km: '12.5' }], token: 'tok-1' });
      request.flush({ data: municipalityApplyDto() });

      expect(facade.result()).toEqual(jasmine.objectContaining({ applied: 100, nowCalculated: 90, stillPending: 10 }));
      expect(facade.preview()).toBeNull();
      expect(facade.drafts().size).toBe(0);
      expect(facade.announcement()).toContain('100 viajes completados');
      groups().flush(page(['00002']));
      expect(http.match((r) => r.url.includes('/operations/trips')).length).toBeGreaterThan(0);
    });

    it('cambiar un valor después de la vista previa la descarta: no se aplica algo que no se revisó', () => {
      facade.setDraft('00001', '12');
      reviewed();
      facade.setDraft('00001', '13');

      expect(facade.preview()).toBeNull();
      expect(facade.canApply()).toBeFalse();
      facade.apply();
      http.expectNone(`${COMPLETIONS_URL}/municipality-distance/apply`);
    });

    it('con la carga elegida en el filtro, la vista previa y la lista de grupos la llevan', () => {
      ops.importFileId.set('f-1');
      facade.setDraft('00001', '12');
      facade.requestPreview();
      const request = preview();

      expect(request.request.body.import_file_id).toBe('f-1');
      request.flush({ data: municipalityPreviewDto() });
    });

    it('cambiar la carga descarta la revisión y vuelve a pedir la primera página', () => {
      facade.setDraft('00001', '12');
      reviewed();
      ops.importFileId.set('f-2');
      facade.discardScope();

      expect(facade.preview()).toBeNull();
      expect(groups().request.params.get('import_file_id')).toBe('f-2');
    });

    it('422 INVALID_FIELD_VALUE se dice en esa fila y no abre el aviso general', () => {
      facade.setDraft('00001', '12');
      facade.setDraft('00002', '20');
      facade.requestPreview();
      preview().flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'municipalities.1.distance_km', message: 'Debe ser mayor que 0 y hasta 500', type: 'value_error' }] } }, { status: 422, statusText: 'Unprocessable' });

      expect(facade.serverErrors()).toEqual({ '00002': 'Debe ser mayor que 0 y hasta 500' });
      expect(facade.error()).toBeNull();
      expect(facade.preview()).toBeNull();

      facade.setDraft('00002', '21');
      expect(facade.serverErrors()['00002']).toBeUndefined();
    });

    it('422 sin fila (VALIDATION_ERROR) y 409 COMPANY_BUSY muestran el mensaje del catálogo y no pierden lo escrito', () => {
      facade.setDraft('00001', '12');
      facade.requestPreview();
      preview().flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      expect(facade.error()!.message).toContain('Inténtalo en unos segundos');
      expect(facade.draftOf('00001')).toBe('12');
      expect(facade.busy()).toBeFalse();
    });

    for (const code of ['COMPLETION_TOKEN_EXPIRED', 'COMPLETION_PREVIEW_STALE']) {
      it(`409 ${code}: pide revisar de nuevo, descarta el token y conserva lo escrito`, () => {
        facade.setDraft('00001', '12');
        reviewed();
        facade.apply();
        apply().flush({ error: { code, message: 'x' } }, { status: 409, statusText: 'Conflict' });

        expect(facade.stale()).toBeTrue();
        expect(facade.error()!.code).toBe(code);
        expect(facade.preview()).toBeNull();
        expect(facade.draftOf('00001')).toBe('12');
        facade.apply();
        http.expectNone(`${COMPLETIONS_URL}/municipality-distance/apply`);

        reviewed();
        expect(facade.stale()).toBeFalse();
        expect(facade.canApply()).toBeTrue();
      });
    }

    it('no deja pedir dos veces mientras una petición va en vuelo', () => {
      facade.setDraft('00001', '12');
      facade.requestPreview();
      facade.requestPreview();
      preview().flush({ data: municipalityPreviewDto() });
      expect(facade.busy()).toBeFalse();
    });

    it('un resultado con 0 viajes afectados no se puede aplicar', () => {
      facade.setDraft('00001', '12');
      facade.requestPreview();
      preview().flush({ data: municipalityPreviewDto({ totals: { affected: 0, would_calculate: 0, would_remain_pending: 0, held: 0, skipped_incompatible: 0, expected_kg_co2: '0' } }) });

      expect(facade.canApply()).toBeFalse();
    });

    it('al cambiar de empresa se descarta todo: borradores, vista previa y módulo', () => {
      facade.setDraft('00001', '12');
      reviewed();
      switchCompany(ORG_COORDINADORA.id);

      expect(facade.drafts().size).toBe(0);
      expect(facade.preview()).toBeNull();
      expect(facade.open()).toBeFalse();
    });
  });

  describe('vehículos', () => {
    const group = (action: string, overrides: Partial<Parameters<typeof vehicleGroupDto>[2]> = {}): CompletionGroup => toCompletionGroup(vehicleGroupDto('ABC123', action, overrides));

    beforeEach(() => {
      TestBed.resetTestingModule();
      setup(['ORG_ADMIN']);
      facade.show('vehicle');
      groups().flush(groupsBody([vehicleGroupDto('ABC123', 'SET_VEHICLE_FUEL')], { kind: 'vehicle', total_pages: 1 }));
    });

    it('guarda el combustible elegido, avisa lo reevaluado y refresca los grupos', async () => {
      const g = group('SET_VEHICLE_FUEL');

      facade.setVehicleDraft(g.key, { fuel: 'DIESEL' });
      const done = facade.saveVehicle(g);

      const request = vehicle();

      expect(request.request.body).toEqual({ vehicle_id: 'veh-ABC123', fuel_type: 'DIESEL', confirm_structural: false });
      request.flush({ data: vehicleCompletionDto() });
      await done;

      expect(facade.vehicleOutcomes()[g.key]).toEqual({ message: 'Guardado. 40 viajes reevaluados; 5 siguen pendientes.', canEstimate: false });
      groups().flush(groupsBody([], { kind: 'vehicle', total_pages: 1 }));
    });

    it('si el servidor dice que puede estimarse, lo ofrece sin estimar nada', async () => {
      const g = group('SET_VEHICLE_FUEL');

      facade.setVehicleDraft(g.key, { fuel: 'DIESEL' });
      const done = facade.saveVehicle(g);

      vehicle().flush({ data: vehicleCompletionDto({ estimation: { mode: 'ASK', applied: 0, can_estimate: true } }) });
      await done;

      expect(facade.vehicleOutcomes()[g.key].canEstimate).toBeTrue();
      groups().flush(groupsBody([], { kind: 'vehicle', total_pages: 1 }));
      http.expectNone((r) => r.url.includes('/efficiency/estimate'));
    });

    it('un cambio de configuración que pide confirmación usa el patrón de confirmación y se reenvía con confirm_structural', async () => {
      const g = group('SET_VEHICLE_CONFIGURATION');
      const confirm = spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(true);

      facade.setVehicleDraft(g.key, { configuration: 'C3' });
      const done = facade.saveVehicle(g);

      vehicle().flush({ error: { code: 'VEHICLE_STRUCTURAL_CONFIRMATION_REQUIRED', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });
      await settle();
      expect(confirm).toHaveBeenCalled();

      const second = vehicle();

      expect(second.request.body).toEqual({ vehicle_id: 'veh-ABC123', configuration_code: 'C3', confirm_structural: true });
      second.flush({ data: vehicleCompletionDto() });
      await done;
      groups().flush(groupsBody([], { kind: 'vehicle', total_pages: 1 }));
    });

    it('si la persona no confirma, no se reenvía nada', async () => {
      const g = group('SET_VEHICLE_CONFIGURATION');

      spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(false);
      facade.setVehicleDraft(g.key, { configuration: 'C3' });
      const done = facade.saveVehicle(g);

      vehicle().flush({ error: { code: 'VEHICLE_STRUCTURAL_CONFIRMATION_REQUIRED', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });
      await done;
      http.expectNone(`${COMPLETIONS_URL}/vehicle`);
      expect(facade.vehicleOutcomes()[g.key]).toBeUndefined();
    });

    it('un error del servidor se dice en la fila', async () => {
      const g = group('SET_VEHICLE_FUEL');

      facade.setVehicleDraft(g.key, { fuel: 'DIESEL' });
      const done = facade.saveVehicle(g);

      vehicle().flush({ error: { code: 'VEHICLE_NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });
      await done;

      expect(facade.vehicleErrors()[g.key]).toContain('El vehículo no existe');
      expect(facade.vehicleBusy()).toBeNull();
    });

    it('sin nada elegido no guarda', async () => {
      await facade.saveVehicle(group('SET_VEHICLE_FUEL'));
      http.expectNone(`${COMPLETIONS_URL}/vehicle`);
      expect(facade.vehicleBusy()).toBeNull();
    });

    it('sin el permiso de administrar vehículos no guarda', async () => {
      TestBed.resetTestingModule();
      setup(['ORG_ANALYST']);
      expect(facade.canManageVehicles()).toBeFalse();

      const g = group('SET_VEHICLE_FUEL');

      facade.setVehicleDraft(g.key, { fuel: 'DIESEL' });
      await facade.saveVehicle(g);
      http.expectNone(`${COMPLETIONS_URL}/vehicle`);
      expect(facade.vehicleOutcomes()[g.key]).toBeUndefined();
    });

    it('«Declarar rendimiento» trae el vehículo real para abrir el diálogo existente', () => {
      facade.openEfficiency(group('DECLARE_VEHICLE_EFFICIENCY'));
      const request = http.expectOne(`${VEHICLES_ORG_URL}/vehicles/veh-ABC123`);

      request.flush({ data: vehicleDetailDto({ id: 'veh-ABC123', plate: 'ABC123' }) });
      expect(facade.efficiencyVehicle()!.plate).toBe('ABC123');

      facade.closeEfficiency();
      expect(facade.efficiencyVehicle()).toBeNull();
      groups().flush(groupsBody([], { kind: 'vehicle', total_pages: 1 }));
    });

    it('sin vehículo registrado no hay diálogo que abrir', () => {
      facade.openEfficiency(group('DECLARE_VEHICLE_EFFICIENCY', { form: { ...vehicleGroupDto('ABC123', 'x').form, vehicle_id: null, missing: ['vehicle'] } }));
      http.expectNone((r) => r.url.includes('/vehicles/'));
      expect(facade.efficiencyVehicle()).toBeNull();
    });
  });
});
