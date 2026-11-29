import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildSuperAdmin } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { FreightVehicleDto } from '../../infrastructure/dto/emissions.dto';
import { EmissionsFacade } from './emissions.facade';
import { API, VEHICLES, catalogDto, vehicleDto } from './emissions.fixtures';
import { VehicleCatalogComponent } from './vehicle-catalog.component';
import { DEFAULT_VEHICLE_ROWS, MAX_VEHICLE_ROWS, MIN_VEHICLE_ROWS, VEHICLE_FOOT_PX, VEHICLE_HEAD_PX, VEHICLE_ROW_PX, vehicleRowsFor } from './vehicle-table.fit';

describe('VehicleCatalogComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<VehicleCatalogComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const q = <T extends Element = HTMLElement>(selector: string): T => el().querySelector<T>(selector)!;
  const tableCodes = (): string[] => Array.from(el().querySelectorAll('[data-testid="table-open"]')).map((n) => n.textContent!.trim());
  const click = (selector: string): void => { q(selector).click(); fixture.detectChanges(); };
  const rowFor = (code: string): HTMLElement => Array.from(el().querySelectorAll<HTMLElement>('[data-testid="table-row"]')).find((r) => r.querySelector('[data-testid="table-open"]')!.textContent!.trim() === code)!;
  const buttonFor = (code: string): HTMLButtonElement => rowFor(code).querySelector<HTMLButtonElement>('[data-testid="table-open"]')!;
  const closeDialog = async (testId: string): Promise<void> => {
    const closed = new Promise((resolve) => q<HTMLDialogElement>(`[data-testid="${testId}"]`).addEventListener('close', resolve, { once: true }));
    click('[data-testid="detail-close"]');
    await closed;
    fixture.detectChanges();
  };

  let frame: HTMLElement | undefined;
  /** Pone la tarjeta en un área de contenido alta (como `main` del shell) para que la tabla muestre todas las filas del catálogo de prueba. */
  async function tall(): Promise<void> {
    frame = document.createElement('main');
    frame.style.cssText = 'position: fixed; left: 0; top: 0; width: 988px; height: 1600px; overflow-y: auto; display: flex; flex-direction: column;';
    document.body.appendChild(frame);
    frame.appendChild(el());
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      fixture.detectChanges();
    }
  }
  afterEach(() => frame?.remove());

  function render(items: FreightVehicleDto[] = VEHICLES): void {
    TestBed.inject(EmissionsFacade).loadVehicles();
    http.expectOne(`${API}/vehicles`).flush({ data: catalogDto(items), meta: {} });
    fixture = TestBed.createComponent(VehicleCatalogComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
  });
  afterEach(() => http.verify());

  it('es UNA sola estructura: una tabla con todas las configuraciones, sin tarjetas ni resumen por familia repetidos', async () => {
    render();
    await tall();

    expect(tableCodes()).toEqual(VEHICLES.map((v) => v.code));
    expect(el().querySelectorAll('table').length).toBe(1);
    expect(el().querySelector('[data-testid="vehicle-card"]')).toBeNull();
    expect(el().querySelector('[data-testid="family-summary"]')).toBeNull();
    expect(el().querySelector('[data-testid="open-table"]')).toBeNull();
  });

  it('los filtros de familia traen la cantidad de configuraciones de cada una (la suma es el total)', () => {
    render();
    const counts = Array.from(el().querySelectorAll('[data-testid^="filter-"]')).map((b) => [b.getAttribute('data-testid'), Number(b.querySelector('b')!.textContent)] as const);

    expect(counts[0]).toEqual(['filter-ALL', VEHICLES.length]);
    expect(counts.slice(1).reduce((total, c) => total + c[1], 0)).toBe(VEHICLES.length);
    expect(counts.map((c) => c[0])).toEqual(['filter-ALL', 'filter-RIGID', 'filter-TRACTOR', 'filter-TRAILER', 'filter-BALANCED_TRAILER']);
  });

  it('cada fila trae dibujo, código, nombre, ejes, PBV máx. (el mayor de las variantes; «sin dato verificado» si no hay) y tolerancia', () => {
    render([...VEHICLES.slice(0, 3), vehicleDto({ code: 'C3S3', name: 'Tractocamión', family: 'TRACTOR', truck_axles: 3, trailer_axles: 3, trailer_kind: 'S', total_axles: 6, gross_weight_kg: null, verified: false })]);
    const text = (code: string, id: string): string => rowFor(code).querySelector(`[data-testid="${id}"]`)!.textContent!.trim();

    expect(text('C2', 'vehicle-pbv')).toBe('17.000 kg');
    expect(text('C2', 'vehicle-axles')).toBe('2 ejes');
    expect(rowFor('C2').textContent).toContain('uno delantero y uno trasero');
    expect(rowFor('C2').textContent).toContain('500 kg');
    expect(rowFor('C2').querySelector('svg[role="img"]')).not.toBeNull();
    expect(text('C4', 'vehicle-pbv')).toBe('36.000 kg');
    expect(text('C3S3', 'vehicle-axles')).toBe('6 ejes (3 + 3)');
    expect(text('C3S3', 'vehicle-pbv')).toBe('Sin dato verificado');
  });

  it('el subtítulo cuenta las configuraciones y cita el número de la resolución del servidor', () => {
    render();

    expect(el().textContent).toContain(`${VEHICLES.length} configuraciones según la Resolución 20223040045295.`);
  });

  it('elegir una fila abre el detalle con PBV, tolerancia, dimensiones y la aclaración de carga útil', () => {
    render();
    const button = buttonFor('C2');
    button.focus();
    button.click();
    fixture.detectChanges();
    TestBed.tick();

    const dialog = q<HTMLDialogElement>('[data-testid="vehicle-detail"]');
    expect(dialog.open).toBeTrue();
    expect(q('[data-testid="detail-pbv"]').textContent).toBe('17.000 kg');
    expect(q('[data-testid="detail-tolerance"]').textContent).toBe('500 kg');
    expect(q('[data-testid="detail-length"]').textContent).toBe('12,2 m');
    expect(q('[data-testid="detail-width"]').textContent).toBe('2,6 m');
    expect(q('[data-testid="detail-height"]').textContent).toBe('4,4 m');
    expect(q('[data-testid="detail-pbv-note"]').textContent).toContain('no es la capacidad de carga útil');
    expect(q('[data-testid="detail-citation"]').textContent).toContain('Art. 8');
  });

  it('cerrar el detalle quita el diálogo y devuelve el foco al código de la fila', async () => {
    render();
    const button = buttonFor('C3');
    button.focus();
    button.click();
    fixture.detectChanges();
    TestBed.tick();
    await closeDialog('vehicle-detail');

    expect(el().querySelector('[data-testid="vehicle-detail"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('el detalle muestra el nombre completo, decodifica el código y, en el C3, ofrece las dos disposiciones de ejes', () => {
    render();
    buttonFor('C3').click();
    fixture.detectChanges();
    TestBed.tick();
    const groupsDrawn = (): number[] => Array.from(el().querySelectorAll('[data-testid="vehicle-detail"] g.axle[data-group]')).map((g) => Number(g.getAttribute('data-group')));

    expect(el().querySelector('[data-testid="vehicle-detail"] h2')!.textContent).toBe('Camión rígido de tres ejes (uno delantero y un tándem trasero)');
    expect(Array.from(el().querySelectorAll('[data-testid="code-decoder"] li b')).map((n) => n.textContent)).toEqual(['C', '3']);
    expect(el().querySelector('[data-testid="code-decoder"]')!.textContent).toContain('Camión');
    expect(groupsDrawn()).toEqual([0, 1, 1]);
    click('[data-testid="layout-tandem_steering"]');
    expect(groupsDrawn()).toEqual([0, 0, 1]);
    expect(q('[data-testid="layout-note"]').textContent).toContain('direccionales');
    click('[data-testid="layout-default"]');
    expect(groupsDrawn()).toEqual([0, 1, 1]);
  });

  it('un vehículo sin disposiciones alternativas no muestra el selector y, sin guía, no hay decodificador', () => {
    TestBed.inject(EmissionsFacade).loadVehicles();
    const dto = catalogDto();
    delete dto.code_guide;
    http.expectOne(`${API}/vehicles`).flush({ data: dto, meta: {} });
    fixture = TestBed.createComponent(VehicleCatalogComponent);
    fixture.detectChanges();
    buttonFor('C2').click();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="layout-default"]')).toBeNull();
    expect(el().querySelector('[data-testid="code-decoder"]')).toBeNull();
  });

  it('el detalle de un vehículo con variantes las lista; sin verificar no inventa PBV', async () => {
    render();
    await tall();
    buttonFor('C4').click();
    fixture.detectChanges();
    TestBed.tick();
    expect(el().querySelectorAll('[data-testid="detail-variants"] li').length).toBe(2);
    await closeDialog('vehicle-detail');

    buttonFor('C3R3').click();
    fixture.detectChanges();
    TestBed.tick();

    expect(q('[data-testid="detail-pbv-pending"]').textContent).toContain('no verificado');
    expect(el().querySelector('[data-testid="detail-pbv"]')).toBeNull();
  });

  it('en la tabla los filtros por familia dejan solo esa familia y «Todos» las devuelve', async () => {
    render();
    await tall();

    click('[data-testid="filter-RIGID"]');
    expect(tableCodes()).toEqual(['C2', 'C3', 'C4']);
    click('[data-testid="filter-TRACTOR"]');
    expect(tableCodes()).toEqual(['C2S1', 'C3S3']);
    click('[data-testid="filter-TRAILER"]');
    expect(tableCodes()).toEqual(['C2R2', 'R2', 'C3R3']);
    click('[data-testid="filter-BALANCED_TRAILER"]');
    expect(tableCodes()).toEqual(['C2B1', 'B1']);
    expect(q('[data-testid="filter-BALANCED_TRAILER"]').getAttribute('aria-pressed')).toBe('true');
    click('[data-testid="filter-ALL"]');
    expect(tableCodes().length).toBe(VEHICLES.length);
  });

  it('en la tabla la búsqueda coincide con el código y la designación, sin distinguir mayúsculas', async () => {
    render();
    await tall();
    const type = (value: string): void => { const input = q<HTMLInputElement>('[data-testid="vehicle-search"]'); input.value = value; input.dispatchEvent(new Event('input')); fixture.detectChanges(); };

    type('c3s');
    expect(tableCodes()).toEqual(['C3S3']);
    type('2S1');
    expect(tableCodes()).toEqual(['C2S1']);
    type('zzz');
    expect(tableCodes()).toEqual([]);
    expect(q('[data-testid="vehicles-empty"]').textContent).toContain('Ningún vehículo');
  });

  it('la fuente normativa va en la tabla completa como enlace externo seguro', () => {
    render();
    const link = q<HTMLAnchorElement>('[data-testid="regulation"] a');

    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.href).toBe('https://example.test/norma');
    expect(q('[data-testid="regulation"]').textContent).toContain('MinTransporte');
  });

  it('mientras carga no muestra la tabla', () => {
    TestBed.inject(EmissionsFacade).loadVehicles();
    fixture = TestBed.createComponent(VehicleCatalogComponent);
    fixture.detectChanges();

    expect(el().querySelector('table')).toBeNull();
    http.expectOne(`${API}/vehicles`);
  });

  describe('filas por página según el alto', () => {
    const many = Array.from({ length: 40 }, (_, i) => vehicleDto({ code: `V${i + 1}`, designation: `V${i + 1}` }));

    it('con 40 configuraciones y sin alto que medir se pagina con el valor por defecto y se navega con Anterior / Siguiente', () => {
      render(many);

      expect(tableCodes().length).toBe(DEFAULT_VEHICLE_ROWS);
      expect(q('[data-testid="page-range"]').textContent).toBe(`1–${DEFAULT_VEHICLE_ROWS} de 40`);
      expect(q<HTMLButtonElement>('[data-testid="page-prev"]').disabled).toBeTrue();
      click('[data-testid="page-next"]');
      expect(tableCodes()[0]).toBe(`V${DEFAULT_VEHICLE_ROWS + 1}`);
      click('[data-testid="page-prev"]');
      expect(tableCodes()[0]).toBe('V1');
    });

    it('al filtrar o buscar vuelve a la primera página', () => {
      render(many);
      click('[data-testid="page-next"]');
      const input = q<HTMLInputElement>('[data-testid="vehicle-search"]');
      input.value = 'V1';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(tableCodes()[0]).toBe('V1');
    });
  });

  describe('vehicleRowsFor', () => {
    it('sin medida usa el valor por defecto y nunca baja del mínimo (las 5 de la fila anterior)', () => {
      expect(vehicleRowsFor(null)).toBe(DEFAULT_VEHICLE_ROWS);
      expect(vehicleRowsFor(Number.NaN)).toBe(DEFAULT_VEHICLE_ROWS);
      expect(vehicleRowsFor(0)).toBe(MIN_VEHICLE_ROWS);
      expect(vehicleRowsFor(-50)).toBe(MIN_VEHICLE_ROWS);
    });

    it('cabe una fila más cada VEHICLE_ROW_PX de alto y hay un máximo', () => {
      const base = VEHICLE_HEAD_PX + VEHICLE_FOOT_PX;

      expect(vehicleRowsFor(base + VEHICLE_ROW_PX * 12)).toBe(12);
      expect(vehicleRowsFor(base + VEHICLE_ROW_PX * 12 + VEHICLE_ROW_PX - 1)).toBe(12);
      expect(vehicleRowsFor(base + VEHICLE_ROW_PX * 13)).toBe(13);
      expect(vehicleRowsFor(100000)).toBe(MAX_VEHICLE_ROWS);
    });
  });
});
