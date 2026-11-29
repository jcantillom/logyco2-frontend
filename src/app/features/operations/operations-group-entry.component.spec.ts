import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { COMPLETIONS_URL, OPERATIONS_URL, capped, groupsBody, municipalityGroupDto, operationTripDtos, operationsPageBody, tabCountsDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { OperationsComponent } from './operations.component';

describe('OperationsComponent: «Completar por grupos» (entrada desde «Por completar»)', () => {
  let fixture: ComponentFixture<OperationsComponent>;
  let http: HttpTestingController;
  let navigate: jasmine.Spy;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const lastParams = (): Record<string, unknown> => (navigate.calls.mostRecent().args[1] as { queryParams: Record<string, unknown> }).queryParams;

  function init(options: { roles?: string[]; params?: Record<string, string> } = {}): void {
    TestBed.configureTestingModule({
      imports: [OperationsComponent],
      providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ view: 'pending', ...options.params }) } } }],
    });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, options.roles ?? ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    http.match((r) => r.url.endsWith('/imports/periods') || r.url.endsWith('/imports')).forEach((request) => request.flush({ data: [], meta: {} }));
    http.expectOne((r) => r.url === OPERATIONS_URL && r.method === 'GET').flush(operationsPageBody(operationTripDtos(8), { next: null, total: capped(12) }));
    http.expectOne((r) => r.url === `${OPERATIONS_URL}/summary`).flush({ data: tabCountsDto({ pending: capped(12) }), meta: {} });
    fixture.detectChanges();
  }

  const flushGroups = (): void => {
    http.expectOne((r) => r.url === `${COMPLETIONS_URL}/groups`).flush(groupsBody([municipalityGroupDto('00001'), municipalityGroupDto('00002')]));
    fixture.detectChanges();
  };

  afterEach(() => {
    http.match((r) => r.url.endsWith('/imports/periods') || r.url.endsWith('/imports') || r.url.includes('/groups') || r.url.includes('/operations/')).forEach((request) => !request.cancelled && request.flush({ data: [], meta: {} }));
    http.verify();
  });

  it('en «Por completar» el botón «Completar por grupos» cambia el contenido a la tabla de grupos y «Volver a la lista» regresa', () => {
    init();
    expect(text('[data-testid="group-toggle"]')).toBe('Completar por grupos');
    expect(q('[data-testid="trips-table"]')).not.toBeNull();

    q<HTMLButtonElement>('[data-testid="group-toggle"]')!.click();
    fixture.detectChanges();
    flushGroups();

    expect(q('[data-testid="group-completion"]')).not.toBeNull();
    expect(q('[data-testid="trips-table"]')).toBeNull();
    expect(q('[data-testid="group-toggle"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(text('[data-testid="group-toggle"]')).toBe('Volver a la lista');
    expect(lastParams()['group']).toBe('municipality');

    q<HTMLButtonElement>('[data-testid="group-toggle"]')!.click();
    fixture.detectChanges();

    expect(q('[data-testid="group-completion"]')).toBeNull();
    expect(q('[data-testid="trips-table"]')).not.toBeNull();
    expect(lastParams()['group']).toBeNull();
  });

  it('el botón no aparece sin el permiso de cargar datos ni fuera de «Por completar»', () => {
    init({ roles: ['ORG_VIEWER'] });
    expect(q('[data-testid="group-toggle"]')).toBeNull();
  });

  it('con ?view=pending&group=municipality en la URL abre directamente el módulo', () => {
    init({ params: { group: 'municipality' } });
    flushGroups();

    expect(q('[data-testid="group-completion"]')).not.toBeNull();
  });

  it('al cambiar de pestaña de estado el módulo se cierra y la URL deja de llevar group', () => {
    init({ params: { group: 'municipality' } });
    flushGroups();
    q<HTMLButtonElement>('[data-testid="view-all"]')!.click();
    fixture.detectChanges();
    http.match((r) => r.url.includes('/operations/trips')).forEach((r) => r.flush(operationsPageBody(operationTripDtos(1), { next: null, total: capped(1) })));
    fixture.detectChanges();

    expect(q('[data-testid="group-completion"]')).toBeNull();
    expect(lastParams()['group']).toBeNull();
  });
});
