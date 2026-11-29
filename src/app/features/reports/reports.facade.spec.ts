import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { REPORTS_DOWNLOAD_URL, REPORTS_URL, reportPeriodsDto } from '../../../testing/reports';
import { SessionStore } from '../../core/auth/session.store';
import { ToastService } from '../../core/notifications/toast.service';
import { ReportsFacade } from './reports.facade';
import { switchCompany } from '../../../testing/switch-company';

describe('ReportsFacade', () => {
  let facade: ReportsFacade;
  let http: HttpTestingController;
  let saved: string[];
  const year = new Date().getFullYear();
  const list = (): TestRequest => http.expectOne((r) => r.url === REPORTS_URL);
  const lists = (): TestRequest[] => http.match((r) => r.url === REPORTS_URL);
  const download = (): TestRequest => http.expectOne((r) => r.url === REPORTS_DOWNLOAD_URL);

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(ReportsFacade);
    http = TestBed.inject(HttpTestingController);
    saved = [];
    spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
  }

  /** Carga inicial: el listado y (con permiso) las cargas para el filtro; estas últimas se responden vacías. */
  function open(): void {
    facade.load();
    http.match((r) => r.url.includes('/imports')).forEach((r) => r.flush({ data: [], meta: { page: 1, page_size: 50, total: 0, total_pages: 0 } }));
    list().flush({ data: reportPeriodsDto(), meta: {} });
  }

  afterEach(() => http.match(() => true));

  const periodsRequest = (): TestRequest => http.expectOne((r) => r.url.endsWith('/imports/periods'));
  const periodsOf = (data: readonly { from: string; to: string }[]): object => ({ data: data.map((p) => ({ period_from: p.from, period_to: p.to, imports: 1, rows_read: 10 })), meta: {} });

  it('sin cargas abre con el año en curso completo, granularidad mensual, y deja el dominio en `report`', () => {
    setup();
    facade.load();
    expect(facade.report.status()).toBe('loading');
    periodsRequest().flush(periodsOf([]));
    const r = list();

    expect([r.request.params.get('granularity'), r.request.params.get('from'), r.request.params.get('to')]).toEqual(['month', `${year}-01-01`, `${year}-12-31`]);
    r.flush({ data: reportPeriodsDto(), meta: {} });
    expect(facade.report.status()).toBe('ready');
    expect(facade.report.data()?.rows.length).toBe(3);
    expect(facade.isEmpty()).toBeFalse();
    expect([facade.yearsKnown(), facade.firstYear()]).toEqual([true, null]);
  });

  it('con cargas abre en el último periodo con datos (como el Resumen), no en el año en curso, y de los mismos periodos sale el primer año con datos', () => {
    setup();
    facade.load();
    http.expectNone((r) => r.url === REPORTS_URL);
    periodsRequest().flush(periodsOf([{ from: '2025-01-01', to: '2025-12-31' }, { from: '2023-04-01', to: '2023-12-31' }]));
    const r = list();

    expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2025-01-01', '2025-12-31']);
    expect(facade.period()).toEqual(jasmine.objectContaining({ kind: 'year', year: 2025 }));
    expect([facade.yearsKnown(), facade.firstYear()]).toEqual([true, 2023]);
  });

  it('un último periodo que cruza años abre como «Rango» con sus fechas exactas', () => {
    setup();
    facade.load();
    periodsRequest().flush(periodsOf([{ from: '2025-06-01', to: '2026-02-28' }]));
    const r = list();

    expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2025-06-01', '2026-02-28']);
    expect(facade.period().kind).toBe('range');
  });

  it('si la lista de periodos falla abre en el año en curso y deja el selector con los últimos años', () => {
    setup();
    facade.load();
    periodsRequest().flush({ error: { code: 'X', message: 'x' } }, { status: 403, statusText: 'err' });

    expect(list().request.params.get('from')).toBe(`${year}-01-01`);
    expect(facade.yearsKnown()).toBeFalse();
  });

  it('si la persona cambia el periodo mientras llega la lista, su elección manda y la espera se cancela', () => {
    setup();
    facade.load();
    facade.setPeriod({ kind: 'month', year: 2024, month: 5 });

    expect(periodsRequest().cancelled).toBeTrue();

    const requests = lists().filter((r) => !r.cancelled);

    expect(requests.length).toBe(1);
    expect([requests[0].request.params.get('from'), requests[0].request.params.get('to')]).toEqual(['2024-05-01', '2024-05-31']);
    expect(facade.period().kind).toBe('month');
  });

  it('cambiar la granularidad, el desglose o un filtro vuelve a pedir con los mismos criterios y cancela la petición anterior', () => {
    setup();
    open();
    facade.setGranularity('quarter');
    facade.setGroupBy('fuel');
    const requests = lists();

    expect(requests.length).toBe(2);
    expect(requests[0].cancelled).toBeTrue();
    expect([requests[1].request.params.get('granularity'), requests[1].request.params.get('group_by')]).toEqual(['quarter', 'fuel']);
    requests[1].flush({ data: reportPeriodsDto({ granularity: 'quarter', group_by: 'fuel' }), meta: {} });
    facade.setFuel('DIESEL');
    facade.setPlate('abc-123');
    facade.setVehicleConfiguration(' c2s3 ');
    const last = lists().pop() as TestRequest;

    expect([last.request.params.get('fuel'), last.request.params.get('plate'), last.request.params.get('vehicle_configuration')]).toEqual(['DIESEL', 'ABC123', 'C2S3']);
  });

  it('«Todo» no envía from ni to; un rango se pide solo cuando es válido', () => {
    setup();
    open();
    facade.setPeriod({ kind: 'all' });
    const all = list();

    expect(all.request.params.has('from') || all.request.params.has('to')).toBeFalse();
    all.flush({ data: reportPeriodsDto({ period: { from: '2026-01-15', to: '2026-04-30', derived: true } }), meta: {} });
    expect(facade.report.data()?.period.derived).toBeTrue();

    facade.setPeriod({ kind: 'range', from: '2026-05-01', to: '2026-04-01' });
    expect(facade.periodProblem()).toBe('La fecha inicial no puede ser posterior a la final.');
    expect(facade.query()).toBeNull();
    http.expectNone((r) => r.url === REPORTS_URL);
    expect(facade.report.status()).toBe('idle');

    facade.setPeriod({ from: '2026-03-01', to: '2026-04-01' });
    expect(list().request.params.get('from')).toBe('2026-03-01');
  });

  it('al pasar a «Rango» parte del periodo que ya estaba elegido', () => {
    setup();
    open();
    facade.setPeriod({ kind: 'month', month: 2, year: 2026 });
    lists();
    facade.setPeriod({ kind: 'range' });

    expect([facade.period().from, facade.period().to]).toEqual(['2026-02-01', '2026-02-28']);
    lists();
  });

  it('un rango sin ningún viaje (todas las cubetas vacías) es «vacío»', () => {
    setup();
    facade.load();
    http.match((r) => r.url.includes('/imports')).forEach((r) => r.error(new ProgressEvent('x')));
    list().flush({ data: reportPeriodsDto({ rows: [reportPeriodsDto().rows[2]] }), meta: {} });

    expect(facade.isEmpty()).toBeTrue();
  });

  it('un error del listado deja el recurso en error con el código (GRANULARITY_TOO_FINE)', () => {
    setup();
    facade.load();
    http.match((r) => r.url.includes('/imports')).forEach((r) => r.error(new ProgressEvent('x')));
    list().flush({ error: { code: 'GRANULARITY_TOO_FINE', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });

    expect(facade.report.status()).toBe('error');
    expect(facade.report.error()?.code).toBe('GRANULARITY_TOO_FINE');
  });

  it('descargar envía los mismos parámetros del listado más el formato, guarda el archivo con el nombre del servidor y avisa', () => {
    setup();
    open();
    facade.setGranularity('week');
    lists();
    const toast = spyOn(TestBed.inject(ToastService), 'success');
    facade.download('csv');
    const r = download();

    expect(facade.downloading()).toBe('csv');
    expect([r.request.params.get('format'), r.request.params.get('granularity'), r.request.params.get('from')]).toEqual(['csv', 'week', `${year}-01-01`]);
    r.flush(new Blob(['a;b']), { headers: { 'Content-Disposition': 'attachment; filename="emisiones-semanal_x.csv"' } });
    expect(saved).toEqual(['emisiones-semanal_x.csv']);
    expect(facade.downloading()).toBeNull();
    expect(toast).toHaveBeenCalledWith('Descarga lista: emisiones-semanal_x.csv');
  });

  it('sin Content-Disposition legible calcula el nombre con el patrón del servidor y las fechas del periodo', () => {
    setup();
    open();
    facade.download('xlsx');
    download().flush(new Blob(['x']));

    expect(saved).toEqual([`emisiones-mensual_${year}0101_${year}1231.xlsx`]);
  });

  it('con «Todo» el nombre de respaldo usa el periodo que derivó el servidor', () => {
    setup();
    open();
    facade.setPeriod({ kind: 'all' });
    list().flush({ data: reportPeriodsDto({ period: { from: '2026-01-15', to: '2026-04-30', derived: true } }), meta: {} });
    facade.download('xlsx');
    download().flush(new Blob(['x']));

    expect(saved).toEqual(['emisiones-mensual_20260115_20260430.xlsx']);
  });

  it('un error de la descarga (429 EXPORT_BUSY) se guarda y se avisa con el mensaje de Reportes, sin guardar nada', async () => {
    setup();
    open();
    const toast = spyOn(TestBed.inject(ToastService), 'error');
    facade.download('xlsx');
    download().flush(new Blob([JSON.stringify({ error: { code: 'EXPORT_BUSY', message: 'x' } })], { type: 'application/json' }), { status: 429, statusText: 'Too Many Requests' });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(saved).toEqual([]);
    expect(facade.downloading()).toBeNull();
    expect(facade.downloadError()?.code).toBe('EXPORT_BUSY');
    expect(toast).toHaveBeenCalledWith('Hay otra descarga en curso. Inténtalo de nuevo en unos segundos.');
  });

  it('sin el permiso reports:download (ORG_VIEWER) no descarga nada', () => {
    setup(['ORG_VIEWER']);
    open();
    facade.download('xlsx');

    expect(facade.canDownload()).toBeFalse();
    http.expectNone((r) => r.url === REPORTS_DOWNLOAD_URL);
  });

  it('una sola descarga a la vez, y `stop()` cancela la que va en curso sin guardar nada', async () => {
    setup();
    open();
    facade.download('xlsx');
    facade.download('csv');
    const r = download();

    facade.stop();
    expect(r.cancelled).toBeTrue();
    expect(facade.downloading()).toBeNull();
    expect(saved).toEqual([]);
  });

  it('cambiar de empresa descarta el estado y una descarga de la empresa anterior no se guarda', () => {
    setup();
    open();
    facade.setFuel('DIESEL');
    lists();
    facade.download('xlsx');
    const r = download();

    switchCompany(ORG_COORDINADORA.id);
    TestBed.flushEffects();

    expect(facade.fuel()).toBe('');
    expect(facade.report.status()).toBe('idle');
    expect(r.cancelled).toBeTrue();
    expect(saved).toEqual([]);
  });

  it('«Quitar filtros» limpia los cuatro filtros y conserva periodo, granularidad y desglose', () => {
    setup();
    open();
    facade.setGranularity('week');
    facade.setGroupBy('fuel');
    facade.setFuel('DIESEL');
    facade.setPlate('ABC123');
    lists();
    facade.clearFilters();

    expect(facade.hasFilters()).toBeFalse();
    expect([facade.granularity(), facade.groupBy(), facade.period().kind]).toEqual(['week', 'fuel', 'year']);
    const last = lists().pop() as TestRequest;

    expect(last.request.params.has('fuel') || last.request.params.has('plate')).toBeFalse();
  });
});
