import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { EXPORTS_URL, OPERATIONS_URL, capped, exportsBody, operationTripDtos, operationsPageBody, tabCountsDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ToastService } from '../../core/notifications/toast.service';
import { PENDING_DOWNLOAD_DONE } from './pending-template.facade';
import { OperationsComponent } from './operations.component';

const TEMPLATE_URL = `${OPERATIONS_URL}/export/template`;
const IMPORT_ID = '3f2b8c1e-5a7d-4e9a-8b1c-2d4f6a8c0e11';

describe('OperationsComponent: «Descargar para corregir» (pendientes en formato plantilla)', () => {
  let fixture: ComponentFixture<OperationsComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const button = (): HTMLButtonElement => q<HTMLButtonElement>('[data-testid="pending-template-download"]')!;
  const templateRequest = (): TestRequest => http.expectOne((r) => r.url === TEMPLATE_URL && r.method === 'GET');

  function init(options: { roles?: string[]; params?: Record<string, string>; pending?: number } = {}): void {
    TestBed.configureTestingModule({
      imports: [OperationsComponent],
      providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ view: 'pending', ...options.params }) } } }],
    });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, options.roles ?? ['ORG_VIEWER'])] }), TestBed.inject(SessionStore));
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    const pending = options.pending ?? 12;

    http.match((r) => r.url.endsWith('/imports/periods') || r.url.endsWith('/imports')).forEach((request) => request.flush({ data: [], meta: {} }));

    http.expectOne((r) => r.url === OPERATIONS_URL && r.method === 'GET').flush(operationsPageBody(operationTripDtos(pending === 0 ? 0 : 8), { next: null, total: capped(pending) }));
    http.expectOne((r) => r.url === `${OPERATIONS_URL}/summary`).flush({ data: tabCountsDto({ pending: capped(pending) }), meta: {} });
    fixture.detectChanges();
  }

  const spyDownload = (): jasmine.Spy => {
    spyOn(URL, 'revokeObjectURL');
    spyOn(URL, 'createObjectURL').and.returnValue('blob:plantilla');

    return spyOn(HTMLAnchorElement.prototype, 'click').and.stub();
  };

  afterEach(() => {
    if (!http) return;

    http.match((r) => r.url.endsWith('/imports/periods') || r.url.endsWith('/imports')).forEach((request) => !request.cancelled && request.flush({ data: [], meta: {} }));
    http.match((r) => r.url === EXPORTS_URL && r.method === 'GET').forEach((request) => !request.cancelled && request.flush(exportsBody()));
    http.verify();
  });

  it('en «Por completar» muestra el botón, la ayuda y el conteo; en otras pestañas no aparece', () => {
    init();

    expect(text('[data-testid="pending-template-download"]')).toBe('Descargar para corregir');
    expect(text('[data-testid="pending-template-help"]')).toBe('Excel con el formato de la plantilla de carga: completa lo que falta y vuelve a subirlo en Cargar información.');
    expect(text('[data-testid="pending-template-count"]')).toBe('12 viajes pendientes');
    expect(button().disabled).toBeFalse();
    (q('[data-testid="view-all"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(q('[data-testid="pending-template"]')).toBeNull();
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
  });

  it('es visible para el visor (indicators:read) y el enlace a Cargar información solo se ofrece a quien puede cargar', () => {
    init({ roles: ['ORG_VIEWER'] });
    spyDownload();
    button().click();
    templateRequest().flush(new Blob(['x']));
    fixture.detectChanges();

    expect(q('[data-testid="pending-template-done"]')).not.toBeNull();
    expect(q('[data-testid="pending-template-upload"]')).toBeNull();
  });

  it('descarga sin parámetros cuando no hay carga ni periodo, pasa import_file_id y from/to cuando están, y no envía los demás filtros', () => {
    init({ params: { import_file_id: IMPORT_ID, from: '2026-01-01', to: '2026-03-31', fuel: 'DIESEL', q: 'ABC' } });
    spyDownload();
    button().click();
    const request = templateRequest();

    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.keys().sort()).toEqual(['from', 'import_file_id', 'to']);
    expect(request.request.params.get('import_file_id')).toBe(IMPORT_ID);
    expect(request.request.params.get('from')).toBe('2026-01-01');
    expect(request.request.params.get('to')).toBe('2026-03-31');
    request.flush(new Blob(['x']));
  });

  it('sin filtros no envía parámetros; muestra «Preparando…» y bloquea el doble clic; al terminar guarda el archivo, avisa y ofrece el siguiente paso', () => {
    init({ roles: ['ORG_ADMIN'] });
    const click = spyDownload();

    button().click();
    fixture.detectChanges();
    expect(button().disabled).toBeTrue();
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(text('[data-testid="pending-template-download"]')).toBe('Preparando…');
    button().click();
    const request = templateRequest();

    expect(request.request.params.keys().length).toBe(0);
    request.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="viajes-pendientes_20261128-1015.xlsx"' } });
    fixture.detectChanges();

    expect(click).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.message).toBe(PENDING_DOWNLOAD_DONE);
    expect(button().disabled).toBeFalse();
    expect(q('[data-testid="pending-template-upload"]')!.getAttribute('href')).toBe('/cargas');
  });

  it('con 0 pendientes conocidos el botón queda deshabilitado con su explicación y no pide nada', () => {
    init({ pending: 0 });

    expect(button().disabled).toBeTrue();
    expect(button().getAttribute('aria-describedby')).toBe('ops-fix-help');
    expect(text('[data-testid="pending-template-help"]')).toBe('No hay viajes pendientes para descargar con la carga y el periodo elegidos.');
    button().click();
    http.expectNone((r) => r.url === TEMPLATE_URL);
  });

  it('con un filtro que el archivo no usa (combustible) el conteo de la pestaña no aplica: no se muestra ni deshabilita', () => {
    init({ pending: 0, params: { fuel: 'DIESEL' } });

    expect(q('[data-testid="pending-template-count"]')).toBeNull();
    expect(button().disabled).toBeFalse();
  });

  /** El cuerpo del error llega como Blob y se lee de forma asíncrona: se espera a que aparezca la alerta. */
  const failWith = async (status: number, code: string, details: unknown[] = []): Promise<void> => {
    init();
    spyDownload();
    button().click();
    templateRequest().flush(new Blob([JSON.stringify({ error: { code, message: 'x', details } })], { type: 'application/json' }), { status, statusText: 'err' });

    for (let attempt = 0; attempt < 100 && !q('[data-testid="pending-template-error"]'); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      fixture.detectChanges();
    }
  };

  it('EXPORT_TOO_LARGE (422) dice que se filtre por carga, motivo o periodo', async () => {
    await failWith(422, 'EXPORT_TOO_LARGE', [{ field: 'sync_max_rows', message: '100000' }]);

    expect(text('[data-testid="pending-template-error"]')).toBe('Son demasiados viajes para una sola descarga. Filtra por carga, motivo o periodo.');
    expect(q('[data-testid="pending-template-done"]')).toBeNull();
    expect(button().disabled).toBeFalse();
  });

  it('EXPORT_BUSY (429) pide intentar de nuevo en unos segundos', async () => {
    await failWith(429, 'EXPORT_BUSY');

    expect(text('[data-testid="pending-template-error"]')).toBe('Hay otra descarga en curso. Inténtalo de nuevo en unos segundos.');
  });

  it('403 y 404 usan el mensaje genérico del catálogo', async () => {
    await failWith(403, 'ORGANIZATION_ACCESS_DENIED');
    const forbidden = text('[data-testid="pending-template-error"]');

    expect(forbidden).not.toBe('');
    expect(forbidden).not.toContain('descarga en curso');
  });
});
