import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, batchPreviewOutDto, batchPreviewRowDto, batchSaveOutDto, batchSavedRowDto, manualPlaceDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { TripBatchComponent } from './trip-batch.component';
import { BATCH_PREVIEW_DEBOUNCE_MS, TripBatchFacade } from './trip-batch.facade';
import { BATCH_MAX, GridRow, blankRow } from './trip-batch.view';

const resolved = (code: string, label: string): GridRow['origin'] => ({ text: label, place: { code, label }, options: [], state: 'resolved' });
const complete = (plate: string, overrides: Partial<GridRow> = {}): GridRow => ({ ...blankRow(), plate, dateText: '05/03/2026', origin: resolved('11001', 'Bogotá D.C., Bogotá D.C.'), destination: resolved('05001', 'Medellín, Antioquia'), ...overrides });

describe('TripBatchComponent («Varios»)', () => {
  let fixture: ComponentFixture<TripBatchComponent>;
  let http: HttpTestingController;
  let facade: TripBatchFacade;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.batchPreview);
  const cell = (row: number, column: string): HTMLInputElement => qa<HTMLInputElement>(`[data-testid="batch-row"]`)[row].querySelector<HTMLInputElement>(`[data-col="${column}"]`)!;
  const key = (target: HTMLElement, init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

    target.dispatchEvent(event);
    fixture.detectChanges();

    return event;
  };
  /** Responde la vista previa pendiente con una fila lista por ítem (o lo que diga `rows`). */
  const answer = (rows?: (item: { client_ref: string }, index: number) => ReturnType<typeof batchPreviewRowDto>): void => {
    const request = previews().at(-1)!;
    const items = (request.request.body as { items: { client_ref: string }[] }).items;

    request.flush({ data: batchPreviewOutDto(items.map((item, index) => (rows ? rows(item, index) : batchPreviewRowDto(index, item.client_ref)))), meta: {} });
    fixture.detectChanges();
  };
  const settle = (): void => {
    TestBed.tick();
    tick(BATCH_PREVIEW_DEBOUNCE_MS);
    fixture.detectChanges();
  };

  function init(roles: string[] = ['ORG_ANALYST']): void {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [TripBatchComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripBatchFacade);
    fixture = TestBed.createComponent(TripBatchComponent);
    fixture.detectChanges();
  }

  afterEach(() => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    previews();
    http.match((r) => r.url === MANUAL_URLS.places || r.url === MANUAL_URLS.vehicles);
    http.verify();
    localStorage.clear();
  });

  describe('contenido', () => {
    it('muestra la cuadrícula con su cabecera, una fila en blanco, el resumen fijo y «Guardar» deshabilitado', fakeAsync(() => {
      init();

      expect(q('[role="grid"]')).not.toBeNull();
      expect(qa('[role="columnheader"]').map((n) => n.textContent?.trim()).filter(Boolean)).toEqual(['#', 'Placa', 'Fecha', 'Origen', 'Destino', 'Carga (t)', 'Km', 'Estado', 'Acciones']);
      expect(qa('[data-testid="batch-row"]').length).toBe(1);
      expect(text('[data-testid="count-total"]')).toBe('0');
      expect(q<HTMLButtonElement>('[data-testid="batch-save"]')!.disabled).toBeTrue();
      expect(text('[data-testid="batch-save"]')).toBe('Guardar 0 viajes');
      expect(text('[data-testid="batch-hint"]')).toContain('Pega desde Excel');
    }));

    it('cada celda tiene su nombre accesible con el número de fila y los errores van bajo la celda enlazados con aria-describedby', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123', { dateText: '99/99/2026', cargo: 'x' })]);
      fixture.detectChanges();

      expect(cell(0, 'plate').getAttribute('aria-label')).toBe('Placa, fila 1');
      expect(cell(0, 'date').getAttribute('aria-invalid')).toBe('true');
      expect(text('[data-testid="err-date"]')).toBe('Use dd/mm/aaaa.');
      expect(cell(0, 'date').getAttribute('aria-describedby')).toBe(q('[data-testid="err-date"]')!.id);
      expect(text('[data-testid="err-cargo"]')).toBe('No es un número.');
      expect(text('[data-testid="row-message"]')).toBe('Revisa los datos marcados.');
      settle();
    }));

    it('«Falta…» dice qué dato falta en una fila incompleta', fakeAsync(() => {
      init();
      facade.rows.set([{ ...blankRow(), plate: 'abc123' }]);
      fixture.detectChanges();

      expect(text('[data-testid="row-missing"]')).toBe('Falta la fecha, el origen, el destino');
    }));
  });

  describe('estado, resumen y guardar', () => {
    it('muestra revisando, luego lista con kg y calidad, y un solo botón principal «Guardar N viajes»', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123'), complete('def456')]);
      fixture.detectChanges();
      settle();

      expect(text('[data-testid="row-checking"]')).toContain('Revisando');
      answer();

      expect(qa('[data-testid="cell-status"]')[0].textContent).toContain('Lista');
      expect(text('[data-testid="row-kg"]')).toBe('128,4 kg CO₂');
      expect(text('[data-testid="row-quality"]')).toBe('Media');
      expect(text('[data-testid="count-ready"]')).toBe('2');
      expect(text('[data-testid="batch-kg"]')).toContain('Estimado: 128,4 kg CO₂');
      expect(text('[data-testid="batch-save"]')).toBe('Guardar 2 viajes');
      expect(qa('.btn-primary').length).toBe(1);
    }));

    it('una fila repetida ofrece «Es otro viaje distinto» (pulsable) y dice a qué fila repite', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123'), complete('abc123')]);
      fixture.detectChanges();
      settle();
      answer((item, index) => (index === 1 ? batchPreviewRowDto(index, item.client_ref, { status: 'REPEATED', result: null, repeated_in_batch_with: 0 }) : batchPreviewRowDto(index, item.client_ref)));

      expect(text('[data-testid="count-repeated"]')).toBe('1');
      expect(text('[data-testid="batch-save"]')).toBe('Guardar 1 viaje');
      expect(qa('[data-testid="cell-status"]')[1].textContent).toContain('Parece repetido');
      expect(qa('[data-testid="cell-status"]')[1].textContent).toContain('Repite la fila 1');

      const toggle = q<HTMLButtonElement>('[data-testid="row-distinct"]')!;

      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      toggle.click();
      fixture.detectChanges();

      expect(facade.rows()[1].distinct).toBeTrue();
      expect(text('[data-testid="row-checking"]')).toContain('Revisando');
      settle();
      const request = previews().at(-1)!;

      expect((request.request.body as { items: Record<string, unknown>[] }).items[1]['confirm_distinct']).toBeTrue();
      request.flush({ data: batchPreviewOutDto([batchPreviewRowDto(0, facade.rows()[0].clientRef), batchPreviewRowDto(1, facade.rows()[1].clientRef)]), meta: {} });
      fixture.detectChanges();

      expect(text('[data-testid="count-ready"]')).toBe('2');
      expect(text('[data-testid="count-repeated"]')).toBe('0');
    }));

    it('los errores del servidor van bajo la celda y las demás filas siguen listas', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123'), complete('xyz987')]);
      fixture.detectChanges();
      settle();
      answer((item, index) => (index === 1 ? batchPreviewRowDto(index, item.client_ref, { status: 'REJECTED', result: null, preview: null, error_code: 'INVALID_FIELD_VALUE', errors: [{ field: 'trip_date', message: 'La fecha no está dentro del rango permitido' }] }) : batchPreviewRowDto(index, item.client_ref)));

      expect(qa('[data-testid="err-date"]')[1].textContent?.trim()).toBe('La fecha no está dentro del rango permitido');
      expect(cell(1, 'date').getAttribute('aria-invalid')).toBe('true');
      expect(text('[data-testid="count-rejected"]')).toBe('1');
      expect(text('[data-testid="count-ready"]')).toBe('1');
    }));

    it('«Guardar N viajes» envía, muestra por fila el número, los kg y «Ver», y conserva las rechazadas para corregir', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123'), complete('def456')]);
      fixture.detectChanges();
      settle();
      answer();
      q<HTMLButtonElement>('[data-testid="batch-save"]')!.click();
      fixture.detectChanges();

      expect(q('[data-testid="batch-save"]')!.getAttribute('aria-busy')).toBe('true');
      const request = http.expectOne(MANUAL_URLS.batch);
      const refs = (request.request.body as { items: { client_ref: string }[] }).items.map((i) => i.client_ref);

      request.flush({ data: batchSaveOutDto([batchSavedRowDto(0, refs[0], { trip_ref: 'M-000042' }), batchSavedRowDto(1, refs[1], { status: 'REJECTED', trip_id: null, trip_ref: null, result: null, error_code: 'PLATE_NOT_REGISTERED' })], { kg_co2: '128.4000' }), meta: {} });
      fixture.detectChanges();

      expect(qa('[data-testid="cell-status"]')[0].textContent).toContain('M-000042');
      expect(qa('[data-testid="cell-status"]')[0].textContent).toContain('128,4 kg CO₂');
      expect(q('[data-testid="batch-view"]')!.getAttribute('href')).toContain('trip=trip-b0');
      expect(cell(0, 'plate').readOnly).toBeTrue();
      expect(qa('[data-testid="cell-status"]')[1].textContent).toContain('Rechazada');
      expect(text('[data-testid="err-plate"]')).toBe('');
      expect(qa('[data-testid="err-plate"]')[1].textContent?.trim()).toContain('no está registrado');
      expect(qa('[data-testid="batch-row"]').length).toBe(2);
      expect(text('[data-testid="count-rejected"]')).toBe('1');
      expect(qa('.btn-primary').length).toBe(1);
    }));

    it('si todo se guardó, el botón principal pasa a «Registrar otros viajes» y deja una cuadrícula en blanco', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123')]);
      fixture.detectChanges();
      settle();
      answer();
      q<HTMLButtonElement>('[data-testid="batch-save"]')!.click();
      const request = http.expectOne(MANUAL_URLS.batch);
      const ref = (request.request.body as { items: { client_ref: string }[] }).items[0].client_ref;

      request.flush({ data: batchSaveOutDto([batchSavedRowDto(0, ref)]), meta: {} });
      fixture.detectChanges();

      expect(q('[data-testid="batch-save"]')).toBeNull();
      expect(text('[data-testid="batch-restart"]')).toBe('Registrar otros viajes');
      expect(text('[data-testid="batch-kg"]')).toContain('Guardado');

      q<HTMLButtonElement>('[data-testid="batch-restart"]')!.click();
      fixture.detectChanges();

      expect(qa('[data-testid="batch-row"]').length).toBe(1);
      expect(cell(0, 'plate').value).toBe('');
    }));

    it('un COMPANY_BUSY avisa sin perder las filas y el mismo botón reintenta', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123')]);
      fixture.detectChanges();
      settle();
      answer();
      q<HTMLButtonElement>('[data-testid="batch-save"]')!.click();
      http.expectOne(MANUAL_URLS.batch).flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(text('[data-testid="batch-error"]')).toContain('Sus filas se conservan');
      expect(q<HTMLButtonElement>('[data-testid="batch-save"]')!.disabled).toBeFalse();
      expect(qa('[data-testid="batch-row"]').length).toBe(1);
    }));

    it('un VIEWER ve la cuadrícula pero no puede guardar', fakeAsync(() => {
      init(['ORG_VIEWER']);
      facade.rows.set([complete('abc123')]);
      fixture.detectChanges();
      settle();
      answer();

      expect(q<HTMLButtonElement>('[data-testid="batch-save"]')!.disabled).toBeTrue();
    }));
  });

  describe('teclado', () => {
    it('la cuadrícula no es una parada de Tab (tabindex -1): el foco lo llevan las celdas, y una tecla sobre la cuadrícula misma no hace nada', fakeAsync(() => {
      init();
      facade.rows.set([blankRow(), blankRow()]);
      fixture.detectChanges();
      const grid = q('[data-testid="batch-grid"]')!;

      expect(grid.getAttribute('tabindex')).toBe('-1');
      expect(grid.tabIndex).toBe(-1);
      expect(qa<HTMLInputElement>('[data-testid="batch-row"] input').every((input) => input.tabIndex === 0)).toBeTrue();

      grid.focus();
      const event = key(grid, { key: 'Enter' });

      expect(event.defaultPrevented).toBeFalse();
      expect(facade.rows().length).toBe(2);
      cell(0, 'plate').focus();

      expect(document.activeElement).toBe(cell(0, 'plate'));
      settle();
    }));

    it('Enter baja a la misma columna de la fila siguiente y, en la última, agrega una fila y se queda en esa columna', fakeAsync(() => {
      init();
      facade.rows.set([blankRow(), blankRow()]);
      fixture.detectChanges();
      cell(0, 'cargo').focus();

      const event = key(cell(0, 'cargo'), { key: 'Enter' });
      tick();
      fixture.detectChanges();

      expect(event.defaultPrevented).toBeTrue();
      expect(document.activeElement).toBe(cell(1, 'cargo'));

      key(cell(1, 'cargo'), { key: 'Enter' });
      tick();
      fixture.detectChanges();

      expect(facade.rows().length).toBe(3);
      expect(document.activeElement).toBe(cell(2, 'cargo'));
      settle();
    }));

    it('las flechas arriba y abajo recorren las filas; en la primera, arriba no hace nada', fakeAsync(() => {
      init();
      facade.rows.set([blankRow(), blankRow()]);
      fixture.detectChanges();
      cell(0, 'plate').focus();
      key(cell(0, 'plate'), { key: 'ArrowDown' });
      tick();
      fixture.detectChanges();

      expect(document.activeElement).toBe(cell(1, 'plate'));

      key(cell(1, 'plate'), { key: 'ArrowUp' });
      tick();
      fixture.detectChanges();
      key(cell(0, 'plate'), { key: 'ArrowUp' });
      tick();
      fixture.detectChanges();

      expect(document.activeElement).toBe(cell(0, 'plate'));
    }));

    it('las flechas laterales saltan de celda solo al llegar al borde del texto', fakeAsync(() => {
      init();
      facade.rows.set([{ ...blankRow(), plate: 'ABC123' }]);
      fixture.detectChanges();
      const plate = cell(0, 'plate');

      plate.focus();
      plate.setSelectionRange(2, 2);
      key(plate, { key: 'ArrowRight' });
      tick();

      expect(document.activeElement).toBe(plate);

      plate.setSelectionRange(6, 6);
      const event = key(plate, { key: 'ArrowRight' });
      tick();
      fixture.detectChanges();

      expect(event.defaultPrevented).toBeTrue();
      expect(document.activeElement).toBe(cell(0, 'date'));

      cell(0, 'date').setSelectionRange(0, 0);
      key(cell(0, 'date'), { key: 'ArrowLeft' });
      tick();

      expect(document.activeElement).toBe(plate);
    }));

    it('las teclas con Ctrl o Alt no se tocan (dejan los atajos del navegador)', fakeAsync(() => {
      init();
      facade.rows.set([blankRow(), blankRow()]);
      fixture.detectChanges();
      cell(0, 'plate').focus();
      const event = key(cell(0, 'plate'), { key: 'ArrowDown', ctrlKey: true });
      tick();

      expect(event.defaultPrevented).toBeFalse();
      expect(document.activeElement).toBe(cell(0, 'plate'));
    }));

    it('Enter en el municipio lo confirma con el catálogo antes de bajar', fakeAsync(() => {
      init();
      facade.rows.set([{ ...blankRow(), origin: { text: 'Medellín', place: null, options: [], state: 'typed' } }, blankRow()]);
      fixture.detectChanges();
      cell(0, 'origin').focus();
      key(cell(0, 'origin'), { key: 'Enter' });
      http.expectOne((r) => r.url === MANUAL_URLS.places && r.params.get('q') === 'Medellín').flush({ data: [manualPlaceDto()], meta: {} });
      tick();
      fixture.detectChanges();

      expect(facade.rows()[0].origin.place?.code).toBe('05001');
      expect(document.activeElement).toBe(cell(1, 'origin'));
    }));
  });

  describe('pegar y municipios ambiguos', () => {
    const paste = (data: string): ClipboardEvent => {
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() });

      event.clipboardData!.setData('text/plain', data);
      q('[role="grid"]')!.dispatchEvent(event);
      fixture.detectChanges();

      return event;
    };

    it('pegar tabuladores llena las filas, avisa en un mensaje y no deja escribir el texto crudo en la celda', fakeAsync(() => {
      init();
      const event = paste('abc-123\t05/03/2026\tBogotá\tMedellín\t28,5\nxyz987\t06/03/2026\tCali\tYumbo');

      expect(event.defaultPrevented).toBeTrue();
      expect(qa('[data-testid="batch-row"]').length).toBe(2);
      expect(cell(0, 'plate').value).toBe('ABC123');
      expect(cell(0, 'cargo').value).toBe('28.5');
      expect(text('[data-testid="batch-notice"]')).toContain('Se pegaron 2 filas');
      expect(text('[data-testid="batch-live"]')).toContain('Se pegaron 2 filas');
      http.match((r) => r.url === MANUAL_URLS.places).forEach((request) => request.flush({ data: [], meta: {} }));
      fixture.detectChanges();

      expect(text('[data-testid="err-origin"]')).toBe('No está en el catálogo.');
      settle();
    }));

    it('pegar un solo valor (sin tabuladores ni saltos) deja el comportamiento normal de la celda', fakeAsync(() => {
      init();

      expect(paste('ABC123').defaultPrevented).toBeFalse();
      expect(paste('ABC123\n').defaultPrevented).toBeFalse();
    }));

    it('un municipio ambiguo muestra su elección en la fila y nunca se elige solo', fakeAsync(() => {
      init();
      paste('abc123\t05/03/2026\tSanta Rosa\tMedellín');
      const lookups = http.match((r) => r.url === MANUAL_URLS.places);

      lookups.find((r) => r.request.params.get('q') === 'Santa Rosa')!.flush({ data: [manualPlaceDto({ code: '19701', municipality: 'Santa Rosa', department: 'Cauca', label: 'Santa Rosa, Cauca' }), manualPlaceDto({ code: '13683', municipality: 'Santa Rosa', department: 'Bolívar', label: 'Santa Rosa, Bolívar' })], meta: {} });
      lookups.find((r) => r.request.params.get('q') === 'Medellín')!.flush({ data: [manualPlaceDto()], meta: {} });
      fixture.detectChanges();

      const pick = q<HTMLSelectElement>('[data-testid="pick-origin"]')!;

      expect(pick.getAttribute('aria-label')).toContain('Origen, fila 1');
      expect(Array.from(pick.options).map((o) => o.textContent?.trim())).toEqual(['Elige cuál…', 'Santa Rosa, Cauca', 'Santa Rosa, Bolívar']);
      expect(facade.rows()[0].origin.place).toBeNull();
      expect(text('[data-testid="row-message"]')).toBe('Revisa los datos marcados.');

      pick.value = '13683';
      pick.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(facade.rows()[0].origin.place?.label).toBe('Santa Rosa, Bolívar');
      expect(q('[data-testid="pick-origin"]')).toBeNull();
      settle();
    }));
  });

  describe('filas', () => {
    it('duplicar y eliminar con sus nombres accesibles; «Agregar fila» se deshabilita en el máximo', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123')]);
      fixture.detectChanges();

      expect(q('[data-testid="row-duplicate"]')!.getAttribute('aria-label')).toBe('Duplicar la fila 1');
      q<HTMLButtonElement>('[data-testid="row-duplicate"]')!.click();
      fixture.detectChanges();

      expect(qa('[data-testid="batch-row"]').length).toBe(2);
      expect(cell(1, 'plate').value).toBe('abc123');

      q<HTMLButtonElement>('[data-testid="row-delete"]')!.click();
      fixture.detectChanges();

      expect(qa('[data-testid="batch-row"]').length).toBe(1);

      facade.rows.set(Array.from({ length: BATCH_MAX }, () => blankRow()));
      facade.setPageSize(8);
      fixture.detectChanges();

      expect(text('[data-testid="batch-add"]')).toBe('Máximo 25 filas');
      expect(q<HTMLButtonElement>('[data-testid="batch-add"]')!.disabled).toBeTrue();
      settle();
    }));

    it('«Más columnas» agrega consumo y rendimiento con su unidad (deshabilitada sin combustible conocido)', fakeAsync(() => {
      init();
      facade.rows.set([complete('abc123')]);
      fixture.detectChanges();

      expect(q('[data-testid="cell-consumption"]')).toBeNull();
      q<HTMLButtonElement>('[data-testid="batch-extras"]')!.click();
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      fixture.detectChanges();

      expect(text('[data-testid="batch-extras"]')).toBe('Menos columnas');
      expect(cell(0, 'consumption').placeholder).toBe('Consumo real');
      expect(q<HTMLSelectElement>('[data-testid="cell-consumption-unit"]')!.disabled).toBeTrue();
      expect(q('[data-testid="cell-efficiency"]')).not.toBeNull();
      settle();
    }));

    it('el paginador recorre las filas de más y dice qué filas se ven', fakeAsync(() => {
      init();
      facade.rows.set(Array.from({ length: 12 }, (_, index) => ({ ...blankRow(), plate: `AAA${100 + index}` })));
      facade.setPageSize(5);
      fixture.detectChanges();

      expect(qa('[data-testid="batch-row"]').length).toBe(5);
      expect(text('[data-testid="batch-range"]')).toBe('Filas 1–5 de 12');
      expect(q<HTMLButtonElement>('[data-testid="batch-prev"]')!.disabled).toBeTrue();

      q<HTMLButtonElement>('[data-testid="batch-next"]')!.click();
      q<HTMLButtonElement>('[data-testid="batch-next"]')!.click();
      fixture.detectChanges();

      expect(text('[data-testid="batch-range"]')).toBe('Filas 11–12 de 12');
      expect(qa('[data-testid="batch-row"]').length).toBe(2);
      expect(cell(0, 'plate').value).toBe('AAA110');
      expect(qa('[data-testid="batch-row"] .n')[0].textContent?.trim()).toBe('11');
      expect(q<HTMLButtonElement>('[data-testid="batch-next"]')!.disabled).toBeTrue();
    }));
  });

  describe('estilos', () => {
    it('el CSS usa solo tokens (sin hexadecimales ni rgb()), tintes permitidos y no crea una región con scroll', fakeAsync(() => {
      init();
      const css = Array.from(document.querySelectorAll('style'))
        .map((st) => (st.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' '))
        .filter((c) => c.includes('.strip') && c.includes('.sheet'))
        .join('\n');

      expect(css).toContain('.strip');
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
      expect(css).not.toMatch(/rgb\(/);
      expect(css).not.toMatch(/overflow(-y|-x)?:\s*(auto|scroll)/);

      for (const m of Array.from(css.matchAll(/color-mix\(in srgb, [^,]+ (\d+)%/g))) expect([14, 20, 40, 60, 80]).toContain(Number(m[1]));
    }));
  });

  describe('cabe en la ventana sin scroll (fit)', () => {
    let frame: HTMLElement;
    const original = Object.getOwnPropertyDescriptor(window, 'innerHeight');

    /** El shell ocupa unos 150 px arriba (barra, migas, título y pestañas): la cuadrícula arranca debajo. */
    const SHELL_TOP = 150;

    async function layout(innerHeight: number, width: number): Promise<void> {
      Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => innerHeight });
      frame = document.createElement('div');
      frame.style.cssText = `position: fixed; left: 0; top: 0; width: ${width}px; height: ${innerHeight}px; overflow: hidden; display: flex; flex-direction: column;`;
      const spacer = document.createElement('div');

      spacer.style.cssText = `flex: none; height: ${SHELL_TOP}px;`;
      frame.append(spacer);
      document.body.appendChild(frame);
      frame.appendChild(el());
      fixture.componentInstance.measure();
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        fixture.detectChanges();
        fixture.componentInstance.measure();
      }
    }

    afterEach(async () => {
      frame?.remove();

      if (original) Object.defineProperty(window, 'innerHeight', original);

      // Estas pruebas corren con relojes reales: el borrador se escribe 500 ms después del último cambio; se espera y se limpia para no dejar nada en el almacenamiento.
      await new Promise((resolve) => setTimeout(resolve, 600));
      localStorage.clear();
    });

    for (const [innerHeight, extras] of [[800, false], [650, false], [800, true], [650, true]] as const) {
      it(`a ${innerHeight} px de alto${extras ? ' con «Más columnas»' : ''}, con 25 filas, no hay scroll: las filas por página salen del alto y un paginador recorre el resto`, async () => {
        init();
        facade.rows.set(Array.from({ length: BATCH_MAX }, (_, index) => ({ ...complete(`AAA${100 + index}`), saveError: null })));
        facade.setExtras(extras);
        fixture.detectChanges();
        await layout(innerHeight, 988);

        const grid = q('[role="grid"]')!;
        const strip = q('[data-testid="batch-strip"]')!;
        const frameTop = frame.getBoundingClientRect().top;
        const bottom = Math.round(strip.getBoundingClientRect().bottom - frameTop);

        console.info(`[fit batch ${innerHeight}px${extras ? ' +extras' : ''}] ${facade.pageSize()} filas por página de ${BATCH_MAX}; el resumen fijo llega a ${bottom} de ${innerHeight}; scrollHeight ${frame.scrollHeight} <= ${frame.clientHeight}`);
        expect(facade.pageSize()).toBeGreaterThanOrEqual(2);
        expect(facade.pageSize()).toBeLessThan(BATCH_MAX);
        expect(facade.pageCount()).toBeGreaterThan(1);
        expect(frame.scrollHeight).withContext('sin scroll').toBeLessThanOrEqual(frame.clientHeight);
        expect(bottom).withContext('el resumen fijo cabe').toBeLessThanOrEqual(innerHeight);
        expect(grid.scrollHeight).toBeLessThanOrEqual(grid.clientHeight);
      });
    }

    it('con más alto caben más filas por página', async () => {
      init();
      facade.rows.set(Array.from({ length: BATCH_MAX }, (_, index) => complete(`AAA${100 + index}`)));
      fixture.detectChanges();
      await layout(650, 988);
      const small = facade.pageSize();

      frame.remove();
      await layout(1100, 988);

      expect(facade.pageSize()).toBeGreaterThan(small);
    });
  });
});
