import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { manualTripDetailDto } from '../../../testing/manual-trips';
import { EXPORTS_URL, OPERATIONS_URL, capped, exportsBody, operationTripDto, operationsPageBody, tabCountsDto, tripDetailDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { OperationTripDto } from '../../infrastructure/dto/operations.dto';
import { OperationsComponent } from './operations.component';
import { OperationsFacade } from './operations.facade';

describe('Viajes: «Editar viaje» y versiones de un viaje corregido', () => {
  let fixture: ComponentFixture<OperationsComponent>;
  let http: HttpTestingController;
  let navigate: jasmine.Spy;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (selector: string, index = 0): void => {
    qa(selector)[index].click();
    fixture.detectChanges();
  };
  const manualRow = (): OperationTripDto => operationTripDto({ id: 'trip-m1', trip_id: 'M-000123', plate: 'ABC123', file_name: 'Registros manuales', source: 'MANUAL' });

  function open(detail: ReturnType<typeof tripDetailDto>, roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ imports: [OperationsComponent], providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    http.expectOne((r) => r.url === OPERATIONS_URL && r.method === 'GET').flush(operationsPageBody([manualRow()], { next: null, total: capped(1) }));
    http.expectOne(`${OPERATIONS_URL}/summary`).flush({ data: tabCountsDto(), meta: {} });
    http.match((r) => r.url.endsWith('/imports/periods')).forEach((request) => request.flush({ data: [], meta: {} }));
    http.match((r) => r.url.endsWith('/imports') && r.method === 'GET').forEach((request) => request.flush({ data: [], meta: {} }));
    fixture.detectChanges();
    click('[data-testid="open-detail"]');
    http.expectOne(`${OPERATIONS_URL}/trip-m1`).flush({ data: detail, meta: {} });
    fixture.detectChanges();
  }

  afterEach(() => {
    if (!http) return;

    http.match((r) => r.url === EXPORTS_URL && r.method === 'GET').forEach((request) => !request.cancelled && request.flush(exportsBody()));
    http.match((r) => r.url.endsWith('/imports/periods') || (r.url.endsWith('/imports') && r.method === 'GET'));
    http.verify();
  });

  it('«Editar viaje» lleva a Registrar viaje en modo corrección con el id del viaje', () => {
    open(manualTripDetailDto());
    click('[data-testid="detail-actions-button"]');
    click('[data-testid="edit-action"]');

    expect(navigate).toHaveBeenCalledWith(['/operaciones/registrar'], { queryParams: { edit: 'trip-m1' } });
  });

  it('un viaje que no se puede anular/corregir muestra «Editar viaje» deshabilitado con el mismo motivo y no navega', () => {
    open(manualTripDetailDto({ voidable: false, void_blocked_reason: 'Este viaje ya fue confirmado con otra empresa; contacta al administrador.' }));
    click('[data-testid="detail-actions-button"]');
    const button = q<HTMLButtonElement>('[data-testid="edit-action"]')!;

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBe('void-why');
    expect(text('[data-testid="void-why"]')).toBe('Este viaje ya fue confirmado con otra empresa; contacta al administrador.');

    button.click();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalledWith(['/operaciones/registrar'], jasmine.anything());
  });

  it('un viaje de archivo no ofrece «Editar viaje»', () => {
    open(tripDetailDto());
    click('[data-testid="detail-actions-button"]');

    expect(q('[data-testid="edit-action"]')).toBeNull();
  });

  it('un VIEWER no ve el menú de acciones', () => {
    open(manualTripDetailDto(), ['ORG_VIEWER']);

    expect(q('[data-testid="detail-actions-button"]')).toBeNull();
  });

  it('un viaje corregido muestra «Reemplaza a M-000011» y un clic abre esa versión', () => {
    const base = manualTripDetailDto();

    open(manualTripDetailDto({ identity: { ...base.identity, supersedes: { id: 'trip-m0', trip_id: 'M-000011' } } }));

    expect(text('[data-testid="detail-info"]')).toContain('Reemplaza a M-000011');
    const link = q<HTMLButtonElement>('[data-testid="version-link"]')!;

    expect(link.textContent?.trim()).toBe('Reemplaza a M-000011');
    link.click();
    fixture.detectChanges();
    http.expectOne(`${OPERATIONS_URL}/trip-m0`).flush({ data: tripDetailDto({ identity: { ...tripDetailDto().identity, id: 'trip-m0' } }), meta: {} });
  });

  it('el viaje original anulado dice «Reemplazado por M-000013» y enlaza a la versión nueva', () => {
    const base = manualTripDetailDto();

    open(manualTripDetailDto({ voidable: false, identity: { ...base.identity, superseded_by: { id: 'trip-m3', trip_id: 'M-000013' } } }));

    expect(text('[data-testid="version-link"]')).toBe('Reemplazado por M-000013');
    expect(qa('[data-testid="version-link"]').length).toBe(1);
  });

  it('un viaje sin correcciones no muestra enlaces de versión', () => {
    open(manualTripDetailDto());

    expect(q('[data-testid="version-link"]')).toBeNull();
  });

  it('estando ya en Viajes, un enlace a ?view=pending (aviso «Viajes por completar») cambia la pestaña; la misma vista no hace nada', () => {
    open(manualTripDetailDto());
    const events = TestBed.inject(Router).events as Subject<unknown>;
    const facade = TestBed.inject(OperationsFacade);

    expect(facade.view()).toBe('all');
    events.next(new NavigationEnd(9, '/operaciones?view=pending', '/operaciones?view=pending'));

    expect(facade.view()).toBe('pending');

    events.next(new NavigationEnd(10, '/operaciones?view=pending', '/operaciones?view=pending'));

    expect(facade.view()).toBe('pending');

    events.next(new NavigationEnd(11, '/operaciones/registrar', '/operaciones/registrar'));

    expect(facade.view()).toBe('pending');
  });
});
