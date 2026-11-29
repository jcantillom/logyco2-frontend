import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { buildSuperAdmin, buildUser } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { TrendChartComponent } from '../../shared/ui/charts/trend-chart.component';
import { IntelligenceComponent } from './intelligence.component';

const API = 'http://api.test/api/v1/intelligence';
const dane = { code: 'DANE_ICTC', name: 'ICTC', publisher: 'DANE', url: 'https://www.dane.gov.co', license: null };
const minenergia = { code: 'CREG_FUEL_PRICES', name: 'Precios', publisher: 'CREG', url: 'https://www.minenergia.gov.co', license: null };

const ictcCard = {
  code: 'ICTC_TOTAL', name: 'ICTC · Total nacional', category: 'LOGISTICS_COST', unit: 'Índice (dic. 2015 = 100)', status: 'AVAILABLE', value: 163.81,
  area_code: 'CO', area_name: 'Colombia', reference_period: '2026-09-01', published_at: '2026-10-21', acquired_at: new Date().toISOString(), valid_from: null, valid_to: null,
  kind: 'OFFICIAL', source: dane, variation: { monthly_pct: 0.09, annual_pct: 6.13, year_to_date_pct: 4.2 }, last_success_at: new Date().toISOString(), last_error_code: null,
};
const emptyCard = (code: string, name: string) => ({
  code, name, category: 'ENERGY_MARKET', unit: 'COP/galón', status: 'NO_DATA', value: null, area_code: null, area_name: null, reference_period: null, published_at: null,
  acquired_at: null, valid_from: null, valid_to: null, kind: null, source: minenergia, variation: null, last_success_at: null, last_error_code: null,
});
const history = (code: string, points: number[]) => ({
  code, name: code, unit: 'u', area_code: 'CO', area_name: 'Colombia', source: dane,
  points: points.map((value, i) => ({ reference_period: `2026-0${i + 1}-01`, value, published_at: null, acquired_at: '2026-11-18T10:00:00Z', version: 1, monthly_pct: null, annual_pct: null })),
  areas: [{ code: '11001', name: 'Bogotá' }, { code: '05001', name: 'Medellín' }],
});

describe('IntelligenceComponent (LoGyCO₂ Intelligence)', () => {
  let fixture: ComponentFixture<IntelligenceComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (selector: string): HTMLElement => el().querySelector<HTMLElement>(selector)!;
  const requests = (path: string): TestRequest[] => http.match((r) => r.url === `${API}${path}`).filter((r) => !r.cancelled);

  function create(user = buildSuperAdmin(), section?: string, fit = false): void {
    TestBed.configureTestingModule({ imports: [IntelligenceComponent], providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { data: of({ ...(section ? { section } : {}), ...(fit ? { fit: true } : {}) }) } }] });
    http = TestBed.inject(HttpTestingController);
    signInAs(user, TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(IntelligenceComponent);
    fixture.detectChanges();
  }

  /** Aloja la pantalla en la zona de contenido de una ventana de 800 px (las tablas muestran tantas filas como caben, así que se miden en un alto conocido). */
  let shortFrame: HTMLElement | undefined;
  async function inShortFrame(): Promise<void> {
    if (!shortFrame) {
      shortFrame = document.createElement('div');
      shortFrame.style.cssText = 'position: fixed; left: 0; top: 0; width: 988px; height: 706px; overflow: hidden; display: flex; flex-direction: column;';
      document.body.appendChild(shortFrame);
      shortFrame.appendChild(el());
    }
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      fixture.detectChanges();
    }
  }
  afterEach(() => {
    shortFrame?.remove();
    shortFrame = undefined;
  });

  function answer(options: { featured?: unknown[]; energy?: number[]; costs?: number[]; sourceError?: string | null; cities?: unknown[]; gasolineCities?: unknown[]; gncvCities?: unknown[]; gncv?: number[]; groups?: unknown[] } = {}): void {
    const { featured = [emptyCard('FUEL_ACPM_PRICE', 'Precio del ACPM'), emptyCard('FUEL_GASOLINE_PRICE', 'Precio de la gasolina corriente'), ictcCard], energy = [], costs = [160, 161, 163.81] } = options;
    requests('/summary').forEach((r) => r.flush({ data: { generated_at: new Date().toISOString(), featured } }));
    requests('/sources').forEach((r) => r.flush({ data: { items: [
      { code: 'DANE_ICTC', name: 'ICTC', publisher: 'DANE', url: 'https://www.dane.gov.co', acquisition: 'AUTOMATIC', provider_available: true, frequency: 'Mensual', license: null, notes: null, last_attempt_at: null, last_success_at: '2026-11-18T09:00:00Z', last_error_code: options.sourceError ?? null, last_run_status: 'SUCCESS', last_run_inserted: 1, last_run_revised: 0 },
      { code: 'FUTURA', name: 'Fuente futura', publisher: 'Entidad', url: 'https://example.test', acquisition: 'AUTOMATIC', provider_available: false, frequency: 'Mensual', license: null, notes: null, last_attempt_at: null, last_success_at: null, last_error_code: null, last_run_status: null, last_run_inserted: null, last_run_revised: null },
    ] } }));
    requests('/indicators/FUEL_ACPM_PRICE/history').forEach((r) => r.flush({ data: history('FUEL_ACPM_PRICE', energy) }));
    const areas = (code: string, rows: unknown[]) => ({ data: { code, name: code, unit: 'COP/galón', reference_period: rows.length ? '2026-10-01' : null, source: minenergia, rows } });
    requests('/indicators/FUEL_ACPM_PRICE/areas').forEach((r) => r.flush(areas('FUEL_ACPM_PRICE', options.cities ?? [])));
    requests('/indicators/FUEL_GASOLINE_PRICE/areas').forEach((r) => r.flush(areas('FUEL_GASOLINE_PRICE', options.gasolineCities ?? [])));
    requests('/indicators/FUEL_GNCV_PRICE/areas').forEach((r) => r.flush(areas('FUEL_GNCV_PRICE', options.gncvCities ?? [])));
    requests('/indicators/FUEL_GNCV_PRICE/history').forEach((r) => r.flush({ data: history('FUEL_GNCV_PRICE', options.gncv ?? [3000, 3100, 3200]) }));
    requests('/ictc/groups').forEach((r) => r.flush({ data: { reference_period: '2026-09-01', source: dane, items: options.groups ?? [] } }));
    requests('/indicators/ICTC_TOTAL/history').forEach((r) => r.flush({ data: history('ICTC_TOTAL', costs) }));
    fixture.detectChanges();
  }
  it('muestra el nombre oficial y el subtítulo', () => {
    create(); answer();

    expect(q('h1').textContent!.replace(/\s+/g, ' ')).toContain('LoGyCO2 Intelligence');
    expect(el().textContent).toContain('Inteligencia logística, energética y ambiental para el transporte de carga en Colombia.');
    expect(el().textContent).not.toMatch(/observatori/i);
  });

  it('cada KPI con datos muestra valor, unidad, variaciones, período, fuente y fecha de adquisición', () => {
    create(); answer();

    const card = q('[data-indicator="ICTC_TOTAL"]');
    expect(card.querySelector('[data-testid="value"]')!.textContent).toContain('163,81');
    const text = card.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Índice (dic. 2015 = 100)');
    expect(text).toContain('Sep 2026');
    expect(text).toContain('DANE');
    expect(text).toContain('Adq.');
    expect(text).toContain('Anual');
    expect(card.querySelector('.vstats')!.textContent!.replace(/\s+/g, ' ')).toContain('Mensual↑ +0,09%');
    expect(card.querySelector('.mean')!.textContent).toContain('63,8 % por encima de la base');
    expect(card.textContent).toContain('Período septiembre de 2026');
    expect(text).toContain('6,13%');
  });

  it('un indicador sin datos muestra un estado vacío y NINGÚN número', () => {
    create(); answer();

    const card = q('[data-indicator="FUEL_ACPM_PRICE"]');
    expect(card.querySelector('[data-testid="no-data"]')!.textContent).toContain('Sin información disponible');
    expect(card.querySelector('[data-testid="value"]')).toBeNull();
    expect(card.textContent).not.toMatch(/\d{2,}/);
  });

  it('si la última actualización falló, avisa y conserva el último dato válido', () => {
    create(); answer({ featured: [{ ...ictcCard, last_error_code: 'ICTC_UNREACHABLE' }] });

    const card = q('[data-indicator="ICTC_TOTAL"]');
    expect(card.querySelector('[data-testid="value"]')!.textContent).toContain('163,81');
    expect(card.querySelector('.stale')!.textContent).toContain('Se muestra el último dato válido');
  });

  it('el histórico de costos usa el gráfico', () => {
    create(buildSuperAdmin(), 'costs'); answer();

    expect(el().querySelectorAll('[data-testid="costs"] app-trend-chart').length).toBe(1);
    const chart = fixture.debugElement.query(By.css('[data-testid="costs"] app-trend-chart')).componentInstance as TrendChartComponent;
    expect(chart.series()[0].values).toEqual([160, 161, 163.81]);
  });
  it('el histórico de combustibles sin datos muestra su estado vacío, sin gráfico', () => {
    create(); answer();

    expect(el().querySelector('[data-testid="energy-overview"] app-trend-chart')).toBeNull();
    expect(q('[data-testid="energy-empty"]').textContent).toContain('Sin información disponible');
  });

  describe('Mercado energético: lectura del precio y comparación entre ciudades', () => {
    const city = (code: string, name: string, value: number, previous: number | null = 0) => ({ area_code: code, area_name: name, value, monthly_pct: null, previous_pct: previous });
    const text = (id: string): string => q(`[data-testid="${id}"]`).textContent!.replace(/\s+/g, ' ').trim();

    it('«Lectura» resume el precio actual, el cambio, el período y la posición frente al promedio de ciudades', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616, 11616], cities: [city('CO', 'Colombia', 11616), city('05001', 'Medellín', 11000)] });

      expect(text('energy-price')).toBe('$ 11.616');
      expect(text('energy-change')).toBe('—'); // sin variación publicada en los datos
      expect(text('energy-window')).toBe('↑ +0,14%'); // 11.616 / 11.600 − 1
      expect(text('energy-vs-average')).toBe('↑ +2,72%'); // 11.616 / promedio 11.308 − 1
      expect(text('energy-sentence')).toContain('es $ 11.616 por unidad');
      expect(text('energy-sentence')).toContain('no ha cambiado desde el'); // los dos últimos precios son iguales
    });

    it('si el precio cambió, la frase lo dice con su variación en vez de «no ha cambiado»', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11500, 11616] });

      expect(text('energy-sentence')).not.toContain('no ha cambiado');
      expect(text('energy-sentence')).toMatch(/es \$ 11\.616 por unidad\.$/);
    });

    it('el ranking resume la más barata, la más cara y la diferencia, y escala las barras entre ciudades (no desde cero)', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616], cities: [city('CO', 'Colombia', 11616), city('05001', 'Medellín', 11000, 0.5), city('76001', 'Cali', 12000)] });

      expect(text('city-priciest')).toBe('Cali');
      expect(text('city-cheapest')).toBe('Medellín');
      expect(text('city-spread')).toBe('9,09 %'); // 12.000 / 11.000 − 1
      const widths = Array.from(el().querySelectorAll<HTMLElement>('[data-testid="cities"] .rank .bar i')).map((i) => i.style.width);
      expect(widths).toEqual(['100%', '73%', '30%']); // la más cara 100 %, la más barata 30 %
    });

    it('la ciudad que se está viendo queda resaltada y elegir otra pide su histórico a la API', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616], cities: [city('CO', 'Colombia', 11616), city('05001', 'Medellín', 11000, 0.5)] });

      expect(Array.from(el().querySelectorAll('[data-testid="cities"] .rank li.sel .name')).map((n) => n.textContent!.trim())).toEqual(['Colombia']);
      Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="cities"] .r-row')).find((b) => b.textContent!.includes('Medellín'))!.click();

      expect(requests('/indicators/FUEL_ACPM_PRICE/history').some((r) => r.request.params.get('area_code') === '05001')).toBeTrue();
    });

    it('cada ciudad se compara con el promedio y solo muestra el cambio si lo hubo; sin cambios lo dice una sola vez', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616], cities: [city('CO', 'Colombia', 11616), city('05001', 'Medellín', 11000, 0.5), city('76001', 'Cali', 12000)] });
      const rowText = (name: string): string => Array.from(el().querySelectorAll('[data-testid="cities"] .rank li')).find((li) => li.textContent!.includes(name))!.textContent!.replace(/\s+/g, ' ');

      expect(rowText('Medellín')).toContain('vs. promedio');
      expect(rowText('Medellín')).toContain('↑ +0,5% frente a la publicación anterior');
      expect(rowText('Cali')).not.toContain('frente a la publicación anterior');
      expect(text('city-note')).not.toContain('Ninguna ciudad cambió');

      TestBed.resetTestingModule();
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616], cities: [city('CO', 'Colombia', 11616), city('05001', 'Medellín', 11000)] });

      expect(text('city-note')).toContain('Ninguna ciudad cambió frente a la publicación anterior');
      expect(el().querySelector('[data-testid="cities"]')!.textContent).not.toContain('frente a la publicación anterior 0');
    });

    it('avisa que el eje del gráfico no parte de cero, y solo cuando hay gráfico', () => {
      create(buildSuperAdmin(), 'energy'); answer({ energy: [11600, 11616] });

      expect(text('energy-axis-note')).toContain('no parte de cero');

      TestBed.resetTestingModule();
      create(buildSuperAdmin(), 'energy'); answer({ energy: [] });

      expect(el().querySelector('[data-testid="energy-axis-note"]')).toBeNull();
      expect(el().querySelector('[data-testid="energy-reading"]')).toBeNull();
    });
  });

  it('cambiar de combustible o de grupo de costos vuelve a pedir el histórico a la API (no se agrega en Angular)', () => {
    create(buildSuperAdmin(), 'energy'); answer();

    Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="energy"] .seg button')).find((b) => b.textContent!.includes('Gasolina'))!.click();
    expect(requests('/indicators/FUEL_GASOLINE_PRICE/history').length).toBe(1);

    TestBed.resetTestingModule();
    create(buildSuperAdmin(), 'costs'); answer();
    Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="costs"] [role="tab"]')).find((b) => b.textContent!.includes('Combustibles'))!.click();
    expect(requests('/indicators/ICTC_FUEL/history').length).toBe(1);
  });

  it('la tabla de fuentes muestra el tipo de adquisición y el estado; la importación manual figura como tal', () => {
    create(); answer({ sourceError: 'ICTC_UNREACHABLE' });

    const rows = Array.from(el().querySelectorAll('[data-testid="sources"] tbody tr')).map((r) => r.textContent!.replace(/\s+/g, ' '));
    expect(rows[0]).toContain('Automática');
    expect(rows[0]).toContain('Falló: La fuente del DANE no respondió');
    expect(rows[1]).toContain('Pendiente de fuente automática');
    expect(rows[1]).toContain('Sin datos aún');
  });

  it('solo el administrador de la plataforma ve actualizar e importar', () => {
    create(); answer();
    expect(el().querySelector('[data-testid="intelligence-admin"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="import-fuel"]')).toBeNull(); // la importación manual no existe
    expect(el().querySelector('input[type="file"]')).toBeNull();
    expect(el().textContent).not.toMatch(/importar precios|plantilla/i);
    TestBed.resetTestingModule();

    create(buildUser({ memberships: [] })); answer();
    expect(el().querySelector('[data-testid="intelligence-admin"]')).toBeNull();
  });

  const fail = (path: string, status = 500): void =>
    requests(path).forEach((r) => r.flush({ error: { code: 'INTERNAL_ERROR', message: 'x', request_id: 'req-1' } }, { status, statusText: 'Error' }));

  it('si todo falla por la misma causa muestra UN solo aviso general (con su identificador) y no cinco alertas', () => {
    create();
    ['/summary', '/sources', '/indicators/FUEL_ACPM_PRICE/history', '/indicators/FUEL_ACPM_PRICE/areas', '/indicators/ICTC_TOTAL/history'].forEach((path) => fail(path));
    fixture.detectChanges();

    expect(el().querySelectorAll('.alert-danger').length).toBe(1);
    expect(q('[data-testid="shared-error"]').textContent).toContain('req-1');
    expect(el().querySelectorAll('[data-testid="section-unavailable"]').length).toBe(1);
  });

  it('«Reintentar» vuelve a pedir todo y, si responde bien, el aviso desaparece y se muestran los datos', () => {
    create();
    ['/summary', '/sources', '/indicators/FUEL_ACPM_PRICE/history', '/indicators/FUEL_ACPM_PRICE/areas', '/indicators/ICTC_TOTAL/history'].forEach((path) => fail(path));
    fixture.detectChanges();

    q('[data-testid="shared-retry"]').click();
    answer();

    expect(el().querySelector('[data-testid="shared-error"]')).toBeNull();
    expect(q('[data-indicator="ICTC_TOTAL"] [data-testid="value"]').textContent).toContain('163,81');
  });

  it('un único fallo se explica en su propia sección y el resto sigue funcionando', () => {
    create();
    fail('/indicators/ICTC_TOTAL/history');
    answer();

    expect(el().querySelector('[data-testid="shared-error"]')).toBeNull();
    q('[data-testid="tab-ictc"]').click();
    fixture.detectChanges();
    expect(q('[data-testid="costs-overview"] .alert-danger')).not.toBeNull();
    expect(q('[data-indicator="ICTC_TOTAL"] [data-testid="value"]').textContent).toContain('163,81');
  });

  it('una respuesta 403 se explica con el mensaje del catálogo, una sola vez', () => {
    create(buildUser({ memberships: [] }));
    ['/summary', '/sources', '/indicators/FUEL_ACPM_PRICE/history', '/indicators/FUEL_ACPM_PRICE/areas', '/indicators/ICTC_TOTAL/history'].forEach((path) =>
      requests(path).forEach((r) => r.flush({ error: { code: 'SECTOR_DATA_FORBIDDEN', message: 'x', request_id: 'req-9' } }, { status: 403, statusText: 'Forbidden' })),
    );
    fixture.detectChanges();

    expect(el().querySelectorAll('.alert-danger').length).toBe(1);
    expect(q('[data-testid="shared-error"]').textContent).toContain('No tienes acceso a los indicadores sectoriales');
  });

  it('cada sección es una ruta: la ruta decide qué panel se dibuja, sin pestañas internas', () => {
    const visible = (section?: string): { shown: string[]; title: string } => {
      TestBed.resetTestingModule();
      create(buildSuperAdmin(), section); answer();

      return {
        shown: ['overview', 'energy', 'costs'].filter((id) => el().querySelector(`#panel-${id}`) !== null),
        title: q('h1').textContent!.replace(/\s+/g, ' ').trim(),
      };
    };

    expect(visible()).toEqual({ shown: ['overview'], title: 'LoGyCO2 Intelligence' });
    expect(visible('energy')).toEqual({ shown: ['energy'], title: 'Mercado energético' });
    expect(visible('costs')).toEqual({ shown: ['costs'], title: 'Costos de transporte' });
    expect(el().querySelector('.ig-tabs')).toBeNull();
  });

  it('los accesos del resumen enlazan a las rutas de energía y de costos', () => {
    create(); answer();

    const links = (): (string | null)[] => Array.from(el().querySelectorAll<HTMLAnchorElement>('a.link')).map((a) => a.getAttribute('href'));
    const hrefs = [...links()];
    el().querySelector<HTMLButtonElement>('[data-testid="tab-ictc"]')!.click();
    fixture.detectChanges();
    hrefs.push(...links());
    // La vista general vive en el espacio de la empresa: sus enlaces de detalle no pueden salir a la consola de plataforma (solo SUPER_ADMIN).
    expect(hrefs).toContain('/intelligence/energia');
    expect(hrefs).toContain('/intelligence/costos');
    expect(hrefs.some((href) => href?.startsWith('/plataforma'))).toBeFalse();
  });

  it('«Lectura del índice» calcula último, máximo, mínimo y cambio de la ventana con la serie cargada', () => {
    create(buildSuperAdmin(), 'costs'); answer({ costs: [160, 170, 150, 163.81] });
    const text = (id: string): string => q(`[data-testid="${id}"]`).textContent!.trim();

    expect(text('cost-last')).toBe('163,81');
    expect(text('cost-max')).toBe('170');
    expect(text('cost-min')).toBe('150');
    expect(text('cost-window')).toBe('↑ +2,38%'); // 163,81 / 160 − 1
  });

  it('«Lectura del índice» explica el índice en palabras: cuánto está por encima de la base (dic. 2015 = 100)', () => {
    create(buildSuperAdmin(), 'costs'); answer({ costs: [160, 170, 150, 163.81] });

    expect(q('[data-testid="cost-sentence"]').textContent).toContain('Los costos del transporte de carga están 63,81 % por encima de diciembre de 2015');
    expect(q('[data-testid="cost-stats"]').textContent).toContain('Base: diciembre de 2015 = 100');
    expect(q('[data-testid="cost-stats"]').textContent).toContain('Último mes');
    expect(q('[data-testid="cost-stats"]').textContent).toContain('Últimos 12 meses');
  });

  it('«Lectura del índice» dice dónde está el último dato dentro del período: cerca del máximo, del mínimo o en la zona media', () => {
    const where = (costs: number[]): string => {
      TestBed.resetTestingModule();
      create(buildSuperAdmin(), 'costs'); answer({ costs });

      return q('[data-testid="cost-where"]').textContent!;
    };

    expect(where([150, 160, 170, 169])).toContain('cerca del máximo');
    expect(where([170, 160, 150, 151])).toContain('cerca del mínimo');
    expect(where([160, 170, 150, 160])).toContain('zona media');
  });

  it('la frase de lectura nombra el grupo de costos elegido y no habla de «los costos» en general', () => {
    create(buildSuperAdmin(), 'costs'); answer({ costs: [160, 170, 150, 163.81] });
    Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="costs"] [role="tab"]')).find((b) => b.textContent!.includes('Combustibles'))!.click();

    fixture.detectChanges();

    expect(q('[data-testid="cost-sentence"]').textContent).toContain('El grupo «Combustibles» está');
  });

  it('el gráfico de costos ajusta el eje a los datos y lo avisa, y su subtítulo dice el grupo y el período', () => {
    create(buildSuperAdmin(), 'costs'); answer();
    const chart = fixture.debugElement.query(By.css('[data-testid="costs"] app-trend-chart')).componentInstance as TrendChartComponent;

    expect(chart.fitRange()).toBeTrue();
    expect(q('[data-testid="axis-note"]').textContent).toContain('no parte de cero');
    expect(q('[data-testid="cost-context"]').textContent).toContain('Total nacional · últimos 12 meses');
  });

  it('muestra cuándo se actualizaron por última vez los datos', () => {
    create(); answer();

    expect(q('[data-testid="last-update"]').textContent).toContain('Última actualización general');
  });

  it('el resumen une ACPM y gasolina por ciudad (Bogotá primero) y muestra la variación del ACPM', () => {
    create();
    answer({
      cities: [{ area_code: '05001', area_name: 'Medellín', value: 11394, monthly_pct: -0.3 }, { area_code: '11001', area_name: 'Bogotá', value: 11427, monthly_pct: -0.2 }],
      gasolineCities: [{ area_code: '11001', area_name: 'Bogotá', value: 15856, monthly_pct: -0.1 }],
    });

    const rows = Array.from(el().querySelectorAll('[data-testid="city-table"] tbody tr')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows[0]).toBe('Bogotá$ 11.427$ 15.856↓ -0,2%');
    expect(rows[1]).toContain('Medellín');
    expect(rows[1]).toContain('—'); // sin precio de gasolina en esa ciudad: no se inventa
  });

  it('«ICTC por grupo de costos» lista cada grupo con su variación mensual', () => {
    create();
    answer({ groups: [
      { code: 'ICTC_TOTAL', name: 'Total nacional', value: 163.81, monthly_pct: 0.56, annual_pct: 6.1 },
      { code: 'ICTC_FUEL', name: 'Combustibles', value: 150, monthly_pct: -0.42, annual_pct: 2 },
    ] });

    el().querySelector<HTMLButtonElement>('[data-testid="tab-ictc"]')!.click();
    fixture.detectChanges();
    const rows = Array.from(el().querySelectorAll('[data-testid="groups"] li')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['Total nacional↑ +0,56%', 'Combustibles↓ -0,42%']);
  });

  it('los precios en pesos se muestran con «$» y sin decimales; los índices con dos decimales', () => {
    create();
    answer({ featured: [{ ...emptyCard('FUEL_ACPM_PRICE', 'x'), status: 'AVAILABLE', value: 11427.0, area_name: 'Bogotá', reference_period: '2026-10-01', kind: 'OFFICIAL', variation: { monthly_pct: -0.2, annual_pct: 1, year_to_date_pct: 2 }, acquired_at: new Date().toISOString() }, ictcCard] });

    expect(q('[data-indicator="FUEL_ACPM_PRICE"] [data-testid="value"]').textContent).toBe('$ 11.427');
    expect(q('[data-indicator="ICTC_TOTAL"] [data-testid="value"]').textContent).toBe('163,81');
    expect(q('[data-indicator="FUEL_ACPM_PRICE"] h3').textContent!.trim()).toBe('ACPM');
    expect(q('[data-indicator="FUEL_ACPM_PRICE"] h3').getAttribute('title')).toContain('Diésel (ACPM)');
  });

  it('si el combustible por defecto no tiene datos y otro sí, abre con el que tiene datos (no con un gráfico vacío)', () => {
    create();
    answer({ featured: [emptyCard('FUEL_ACPM_PRICE', 'ACPM'), { ...emptyCard('FUEL_GNCV_PRICE', 'GNCV'), status: 'AVAILABLE', value: 3777, area_name: 'Colombia', reference_period: '2026-11-01', kind: 'OFFICIAL', unit: 'COP/m³', variation: { monthly_pct: 2, annual_pct: 5, year_to_date_pct: 4 }, acquired_at: new Date().toISOString() }, ictcCard] });

    const pressed = Array.from(el().querySelectorAll('[data-testid="energy-overview"] .seg button[aria-pressed="true"]')).map((b) => b.textContent!.trim());
    expect(pressed).toEqual(['GNCV']);
    expect(requests('/indicators/FUEL_GNCV_PRICE/history').length).toBe(0); // ya se pidió y respondió
    expect(el().querySelector('[data-testid="energy-overview"] app-trend-chart')).not.toBeNull();
  });

  it('si ningún combustible tiene datos, la tarjeta se compacta y el ICTC aprovecha el espacio', () => {
    create(); answer({ gncv: [] });

    expect(q('[data-testid="energy-overview"] [data-testid="energy-empty"]').textContent).toContain('Sin información disponible');
    expect(el().querySelector('[data-testid="energy-overview"] app-trend-chart')).toBeNull();
  });

  it('sin precios de ACPM ni gasolina por ciudad, la tarjeta muestra el GNCV por departamento (lo que sí hay)', () => {
    create();
    answer({ gncvCities: [{ area_code: '05', area_name: 'Antioquia', value: 3493.95, monthly_pct: 3.01 }, { area_code: '66', area_name: 'Risaralda', value: 3390, monthly_pct: -1 }] });

    expect(q('[data-testid="city-table"] h3').textContent).toContain('GNCV por departamento');
    const rows = Array.from(el().querySelectorAll('[data-testid="gncv-table"] tbody tr')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['Antioquia$ 3.494↑ +3,01%', 'Risaralda$ 3.390↓ -1%']);
  });

  it('el tablero ya no ejecuta procesos técnicos: solo enlaza a la administración (solo administradores)', () => {
    create(); answer();

    expect(el().querySelector('[data-testid="refresh-sources"]')).toBeNull();
    expect(q('[data-testid="intelligence-admin"]').getAttribute('href')).toBe('/plataforma/intelligence/fuentes');
  });

  const acpmCard = {
    ...emptyCard('FUEL_ACPM_PRICE', 'Precio del ACPM'), status: 'AVAILABLE', value: 11616, area_code: '11001', area_name: 'Bogotá', reference_period: '2026-11-01', published_at: '2026-10-30',
    valid_from: '2026-11-01', kind: 'OFFICIAL', acquired_at: new Date().toISOString(),
    source_url: 'https://gestornormativo.creg.gov.co/gestor/entorno/docs/originales/Circular_CREG_371_2026/', source_reference: 'Circular CREG 371 de 2026',
    source: { ...minenergia, url: 'https://gestornormativo.creg.gov.co/' },
    variation: { monthly_pct: null, annual_pct: 3.1, year_to_date_pct: null, previous_pct: -0.2, previous_date: '2026-10-02' },
  };

  it('el KPI de ACPM muestra la ciudad, el precio en COP/galón, la vigencia, la variación vs. la publicación anterior y el enlace a la circular', () => {
    create(); answer({ featured: [acpmCard, emptyCard('FUEL_GASOLINE_PRICE', 'g'), ictcCard] });

    const card = q('[data-indicator="FUEL_ACPM_PRICE"]');
    expect(card.querySelector('[data-testid="value"]')!.textContent).toBe('$ 11.616');
    const text = card.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Bogotá');
    expect(text).toContain('COP/galón');
    expect(text).toContain('Vigente desde 1 nov 2026');
    expect(card.querySelector('.vstats')!.textContent!.replace(/\s+/g, ' ')).toContain('vs. anterior↓ -0,2%');
    expect(card.querySelector('.vstats')!.textContent).not.toContain('Mensual'); // no hay «mes anterior» con vigencias irregulares
    const link = card.querySelector<HTMLAnchorElement>('.foot a')!;
    expect(link.textContent).toContain('Circular CREG 371 de 2026');
    expect(link.getAttribute('href')).toContain('Circular_CREG_371_2026');
  });

  it('la gráfica de precios CREG ubica las publicaciones por su fecha de vigencia (día y mes, y el año debajo)', () => {
    create();
    answer({ featured: [acpmCard, emptyCard('FUEL_GASOLINE_PRICE', 'g'), ictcCard], energy: [11600, 11616, 11616] });

    const chart = fixture.debugElement.query(By.css('[data-testid="energy-overview"] app-trend-chart')).componentInstance as TrendChartComponent;
    expect(chart.labels().every((label) => /^\d{1,2} [A-Z][a-z]{2}\n\d{4}$/.test(label))).toBeTrue();
    expect(chart.markLast()).toBe('$ 11.616');
  });

  it('la tabla por ciudad usa la variación frente a la publicación anterior del ACPM', () => {
    create();
    answer({
      cities: [{ area_code: '11001', area_name: 'Bogotá', value: 11616, monthly_pct: null, previous_pct: -0.2 }],
      gasolineCities: [{ area_code: '11001', area_name: 'Bogotá', value: 16331, monthly_pct: null, previous_pct: 0 }],
    });

    const row = q('[data-testid="city-table"] tbody tr').textContent!.replace(/\s+/g, ' ').trim();
    expect(row).toBe('Bogotá$ 11.616$ 16.331↓ -0,2%');
  });

  describe('«Ver todas las ciudades»: las cinco primeras y el resto paginado, sin scroll interno', () => {
    const names7 = ['Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Cartagena', 'Bucaramanga', 'Pereira'];
    const cities7 = names7.map((name, i) => ({ area_code: String(11001 + i), area_name: name, value: 11600 + i * 10, monthly_pct: null, previous_pct: (i % 3) - 1 }));
    const gasoline7 = names7.map((name, i) => ({ area_code: String(11001 + i), area_name: name, value: 16300 - i * 7, monthly_pct: null, previous_pct: 0 }));

    it('el resumen muestra las ciudades de ACPM más alto que caben (cinco como mínimo) y ofrece «Ver todas las ciudades» con el total', async () => {
      const names30 = Array.from({ length: 30 }, (_, i) => `Ciudad ${String(i + 1).padStart(2, '0')}`);

      create(undefined, undefined, true);
      answer({ cities: names30.map((name, i) => ({ area_code: String(20000 + i), area_name: name, value: 11000 + i * 10, monthly_pct: null, previous_pct: 0 })), gasolineCities: names30.map((name, i) => ({ area_code: String(20000 + i), area_name: name, value: 16000 - i, monthly_pct: null, previous_pct: 0 })) });
      await inShortFrame();

      const names = Array.from(el().querySelectorAll('[data-testid="top-cities"] tbody tr td:first-child')).map((td) => td.textContent!.trim());
      expect(names.length).toBeGreaterThanOrEqual(5);
      expect(names.length).toBeLessThan(30);
      expect(names).toEqual(names30.slice(-names.length).reverse());
      expect(q('[data-testid="all-cities"]').textContent).toContain('Ver todas las ciudades (30)');
      expect(q('[data-testid="city-table"] p').textContent).toContain(`Las ${names.length} ciudades con el ACPM más alto`);
      expect(q('[data-testid="city-table"] h3').textContent).toContain('Precio de combustibles por ciudad');
    });

    it('con cinco ciudades o menos no hay botón «Ver todas»', () => {
      create(); answer({ cities: cities7.slice(0, 5), gasolineCities: gasoline7.slice(0, 5) });

      expect(el().querySelector('[data-testid="all-cities"]')).toBeNull();
    });

    it('el diálogo pagina de a 8 filas fijas, se ordena por ACPM, gasolina y variación y se filtra sin distinguir tildes', async () => {
      const many = Array.from({ length: 11 }, (_, i) => ({ area_code: String(i + 1), area_name: `Ciudad ${String(i + 1).padStart(2, '0')}`, value: 11000 + i, monthly_pct: null, previous_pct: i === 3 ? 0.9 : 0 }));
      create(undefined, undefined, true); answer({ cities: many, gasolineCities: many.map((c, i) => ({ ...c, value: 16000 - i })) });
      await inShortFrame();
      q('[data-testid="all-cities"]').click();
      fixture.detectChanges();
      const rows = (): string[] => Array.from(el().querySelectorAll('[data-testid="cities-table"] tbody tr th')).map((th) => th.textContent!.trim());
      const sort = (text: string): void => {
        Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="cities-dialog"] .sortbtn')).find((b) => b.textContent!.includes(text))!.click();
        fixture.detectChanges();
      };

      expect((q('[data-testid="cities-dialog"]') as HTMLDialogElement).open).toBeTrue();
      expect(rows().length).toBe(8);
      expect(q('[data-testid="cities-range"]').textContent).toContain('1–8 de 11');
      q('[data-testid="cities-next"]').click();
      fixture.detectChanges();
      expect(rows()).toEqual(['Ciudad 09', 'Ciudad 10', 'Ciudad 11']);
      expect(q('[data-testid="cities-range"]').textContent).toContain('9–11 de 11');
      expect((q('[data-testid="cities-next"]') as HTMLButtonElement).disabled).toBeTrue();

      sort('ACPM'); expect(rows()[0]).toBe('Ciudad 11'); // vuelve a la primera página al reordenar
      sort('Gasolina'); expect(rows()[0]).toBe('Ciudad 01');
      sort('Var. ACPM'); expect(rows()[0]).toBe('Ciudad 04');

      const input = q('[data-testid="city-filter"]') as HTMLInputElement;
      input.value = 'ciudad 07'; input.dispatchEvent(new Event('input')); fixture.detectChanges();
      expect(rows()).toEqual(['Ciudad 07']);
      expect(el().querySelector('[data-testid="cities-next"]')).toBeNull(); // una sola página: sin paginador
    });

    it('la lista del diálogo y las del resumen no tienen áreas con desplazamiento propio', () => {
      create(); answer({ cities: cities7, gasolineCities: gasoline7 });

      for (const node of Array.from(el().querySelectorAll<HTMLElement>('app-intelligence-overview .card, app-intelligence-overview .card *'))) expect(getComputedStyle(node).overflowY).withContext(node.className).not.toBe('auto');
    });
  });

  it('las fuentes se resumen en una línea (cantidad, al día, última actualización) con «Ver fuentes» que abre el detalle', () => {
    create(); answer({ sourceError: 'ICTC_UNREACHABLE' });

    expect(el().querySelectorAll('[data-testid="sources-brief"] li').length).toBe(0);
    const line = q('[data-testid="sources-brief"]').textContent!.replace(/\s+/g, ' ');
    expect(line).toContain('2 fuentes · 0 al día · 1 con error');
    expect(line).toContain('última actualización');
    q('[data-testid="open-sources"]').click();
    expect((q('[data-testid="sources"]').closest('dialog') as HTMLDialogElement).open).toBeTrue();
  });

  it('el GNCV aclara que es un promedio simple y no un precio nacional oficial', () => {
    create(); answer({ featured: [emptyCard('FUEL_ACPM_PRICE', 'a'), emptyCard('FUEL_GASOLINE_PRICE', 'g'), ictcCard, { ...emptyCard('FUEL_GNCV_PRICE', 'GNCV'), status: 'AVAILABLE', value: 3777, area_code: 'CO', area_name: 'Colombia', reference_period: '2026-11-01', acquired_at: new Date().toISOString(), kind: 'OFFICIAL', variation: { monthly_pct: 0.1, annual_pct: 2, year_to_date_pct: 1 } }] });

    expect(q('[data-indicator="FUEL_GNCV_PRICE"] .mean').textContent).toContain('no es un precio nacional único');
    expect(q('[data-indicator="FUEL_GNCV_PRICE"] .mean').getAttribute('title')).toContain('no es un precio nacional oficial único');
  });

  describe('accesibilidad y textos sin recortes', () => {
    it('cada gráfico ofrece su alternativa en tabla (la más reciente primero, de a 5 filas como mínimo) y se vuelve al gráfico', async () => {
      const series = Array.from({ length: 30 }, (_, i) => 150 + i);

      create(buildSuperAdmin(), 'costs', true); answer({ costs: series });
      await inShortFrame();

      expect(el().querySelector('[data-testid="chart-table"]')).toBeNull();
      const toggle = q('[data-testid="costs"] [data-testid="chart-toggle"]');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      toggle.click();
      await inShortFrame();

      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      expect(toggle.textContent).toContain('Ver gráfico');
      expect(el().querySelector('[data-testid="costs"] app-trend-chart')).toBeNull();
      const rows = (): string[] => Array.from(el().querySelectorAll('[data-testid="chart-table"] tbody tr')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
      const perPage = rows().length;

      expect(perPage).toBeGreaterThanOrEqual(5);
      expect(rows()[0]).toContain('179');
      expect(el().querySelector('[data-testid="chart-table"] caption')!.textContent).toContain('más reciente al más antiguo');
      expect(q('[data-testid="chart-table"] [role="status"]').textContent).toContain(`1–${perPage} de 30`);
      q('[data-testid="chart-table-next"]').click();
      fixture.detectChanges();
      expect(rows().length).toBe(Math.min(perPage, 30 - perPage));
      expect(rows()[0]).toContain(String(179 - perPage));

      toggle.click();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="costs"] app-trend-chart')).not.toBeNull();
    });

    it('los títulos de los KPI son cortos (ACPM, Gasolina, ICTC, GNCV) y ni títulos ni frases se cortan con puntos suspensivos', () => {
      const kpi = (code: string, unit: string) => ({ ...acpmCard, code, name: code, unit });
      create(); answer({ featured: [acpmCard, kpi('FUEL_GASOLINE_PRICE', 'COP/galón'), ictcCard, kpi('FUEL_GNCV_PRICE', 'COP/m³')] });

      expect(Array.from(el().querySelectorAll('.ig-kpi h3')).map((h) => h.textContent!.trim())).toEqual(['ACPM', 'Gasolina', 'ICTC', 'GNCV']);
      for (const node of Array.from(el().querySelectorAll<HTMLElement>('.ig-kpi *, .panel-head *'))) {
        const style = getComputedStyle(node);
        expect(style.textOverflow).withContext(node.className || node.tagName).not.toBe('ellipsis');
      }
    });

    it('la vista general se divide en pestañas con semántica ARIA y teclado: las flechas cambian entre combustibles e ICTC', () => {
      create(); answer();
      const tabs = (): HTMLButtonElement[] => Array.from(el().querySelectorAll<HTMLButtonElement>('app-intelligence-overview [role="tab"]'));

      expect(el().querySelector('app-intelligence-overview [role="tablist"]')!.getAttribute('aria-label')).toBe('Evolución');
      expect(tabs().map((t) => t.textContent)).toEqual(['Combustibles', 'Costos de transporte (ICTC)']);
      expect(q('[role="tabpanel"]').getAttribute('aria-labelledby')).toBe('ov-tab-fuel');
      tabs()[0].focus();
      tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      fixture.detectChanges();

      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(q('[role="tabpanel"]').getAttribute('aria-labelledby')).toBe('ov-tab-ictc');
      expect(el().querySelector('[data-testid="costs-overview"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="energy-overview"]')).toBeNull();
    });

    it('los grupos de costos se eligen con pestañas (tablist) en lugar de botones recortados', () => {
      create(buildSuperAdmin(), 'costs'); answer();
      const tabs = Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="costs"] [role="tab"]'));

      expect(el().querySelector('[data-testid="costs"] [role="tablist"]')!.getAttribute('aria-label')).toBe('Grupo de costos');
      expect(tabs.map((t) => t.textContent)).toEqual(['Total nacional', 'Combustibles', 'Insumos', 'Costos fijos y peajes', 'Mantenimiento y repuestos']);
      expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    });
  });

  describe('cabe en la zona de contenido sin scroll de página (fit) en las tres rutas del espacio de empresa', () => {
    /** Zona de contenido del shell a 1280×800: ancho tras el menú lateral y alto de la ventana menos barra superior (64) y márgenes (30). */
    const WIDTH = 988;
    const usable = (innerHeight: number): number => innerHeight - 94;
    let frame: HTMLElement;

    const cities = Array.from({ length: 26 }, (_, i) => ({ area_code: String(10000 + i), area_name: `Ciudad número ${i + 1}`, value: 11000 + i * 13, monthly_pct: null, previous_pct: i % 4 === 0 ? 0.4 : 0 }));
    const groups = ['Total nacional', 'Combustibles', 'Insumos', 'Costos fijos y peajes', 'Mantenimiento y repuestos'].map((name, i) => ({ code: `G${i}`, name, value: 150 + i, monthly_pct: i - 2, annual_pct: i }));
    const available = (code: string, unit: string) => ({ ...acpmCard, code, name: code, unit });
    const fullData = {
      featured: [acpmCard, available('FUEL_GASOLINE_PRICE', 'COP/galón'), ictcCard, { ...available('FUEL_GNCV_PRICE', 'COP/m³'), source_reference: null }],
      energy: [11400, 11450, 11500, 11500, 11550, 11616, 11616, 11620, 11700, 11720, 11800, 11816],
      costs: [150, 152, 155, 157, 160, 161, 163.81],
      cities, gasolineCities: cities, gncvCities: cities, groups,
    };

    /** Aloja la pantalla en una caja del tamaño de la zona de contenido (flex en columna, como `main` del shell) y la deja asentar. */
    async function settle(height: number): Promise<void> {
      frame = document.createElement('div');
      frame.style.cssText = `position: fixed; left: 0; top: 0; width: ${WIDTH}px; height: ${height}px; overflow: hidden; display: flex; flex-direction: column;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        fixture.detectChanges();
      }
    }
    afterEach(() => frame?.remove());

    const measure = (): { scroll: number; client: number; bottom: number } => {
      const top = frame.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame.querySelectorAll('.top, .ig-kpi, .split .card, .srcline, .foot-note, app-tab-strip')).map((n) => n.getBoundingClientRect().bottom - top));

      return { scroll: frame.scrollHeight, client: frame.clientHeight, bottom: Math.round(bottom) };
    };

    for (const [route, section] of [['/intelligence', undefined], ['/intelligence/energia', 'energy'], ['/intelligence/costos', 'costs']] as const) {
      for (const innerHeight of [800, 768]) {
        it(`${route} en una ventana de ${innerHeight} px de alto: sin scroll de página ni áreas con desplazamiento propio`, async () => {
          create(buildSuperAdmin(), section, true);
          answer(fullData);
          await settle(usable(innerHeight));
          const { scroll, client, bottom } = measure();

          // Medición visible en el reporte: scrollHeight <= clientHeight y el último elemento termina dentro de la zona.
          console.info(`[fit ${route} ${innerHeight}px] scrollHeight ${scroll} <= alto útil ${client}; contenido llega a ${bottom}`);
          expect(scroll).toBeLessThanOrEqual(client);
          expect(bottom).toBeLessThanOrEqual(client);
          expect(frame.querySelector('[data-testid="cost-groups"]')).toBeNull();
          for (const node of Array.from(frame.querySelectorAll<HTMLElement>('.card, .card *'))) expect(getComputedStyle(node).overflowY).withContext(node.className).not.toMatch(/auto|scroll/);
          for (const box of Array.from(frame.querySelectorAll<HTMLElement>('.chart-box'))) expect(box.getBoundingClientRect().height).withContext('alto mínimo legible del gráfico').toBeGreaterThanOrEqual(209);
        });
      }
    }

    for (const [route, section] of [['/intelligence', undefined], ['/intelligence/energia', 'energy'], ['/intelligence/costos', 'costs']] as const) {
      it(`${route} en una ventana alta (1080 px): aprovecha el alto, sin vacío debajo ni scroll`, async () => {
        create(buildSuperAdmin(), section, true);
        answer(fullData);
        await settle(usable(1080));
        const { scroll, client, bottom } = measure();
        const cards = Array.from(frame.querySelectorAll<HTMLElement>('.split .card'));
        const frameTop = frame.getBoundingClientRect().top;
        const cardsBottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom - frameTop));
        const foot = frame.querySelector<HTMLElement>('.foot-note, .srcline')!.getBoundingClientRect();

        console.info(`[fit alto ${route} 1080px] scrollHeight ${scroll} <= ${client}; tarjetas llegan a ${Math.round(cardsBottom)}; pie en ${Math.round(foot.top - frameTop)}`);
        expect(scroll).toBeLessThanOrEqual(client);
        expect(bottom).toBeLessThanOrEqual(client);
        // Las tarjetas llegan hasta el pie (solo el hueco entre bloques): no queda una banda vacía debajo del contenido.
        expect(foot.top - frameTop - cardsBottom).toBeLessThanOrEqual(24);
        // El gráfico crece con la ventana (ya no se corta a ≈320 px).
        const charts = Array.from(frame.querySelectorAll<HTMLElement>('.chart-box'));

        for (const box of charts) expect(box.getBoundingClientRect().height).withContext('alto del gráfico').toBeGreaterThan(330);
        // Con el alto de sobra, «Costos de transporte» suma el desglose mensual por grupo (dato que la plataforma ya carga); a 800 px no aparece.
        expect(frame.querySelector('[data-testid="cost-groups"]') !== null).withContext('desglose por grupo').toBe(section === 'costs');
      });
    }

    it('las cuatro tarjetas de lectura de /intelligence/energia quedan en una sola fila (sin tarjeta huérfana)', async () => {
      create(buildSuperAdmin(), 'energy', true);
      answer({ ...fullData, cities: [{ area_code: 'CO', area_name: 'Colombia', value: 11816, monthly_pct: null, previous_pct: 0 }, ...cities] });
      await settle(usable(800));
      const tops = Array.from(frame.querySelectorAll<HTMLElement>('.e-tile')).map((t) => Math.round(t.getBoundingClientRect().top));

      expect(tops.length).toBe(4);
      expect(new Set(tops).size).toBe(1);
    });

    it('en la consola (sin «fit») la pantalla mide al menos el alto de la ventana y crece, sin recortar', async () => {
      create(buildSuperAdmin(), 'costs', false);
      answer(fullData);
      await settle(2000);

      expect(q('.intel').classList.contains('fit')).toBeFalse();
      expect(frame.scrollHeight).toBeLessThanOrEqual(frame.clientHeight);
    });
  });
});
