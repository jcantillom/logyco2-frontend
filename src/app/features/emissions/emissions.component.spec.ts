import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { buildSuperAdmin } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { NAV_ITEMS } from '../../shared/layouts/nav-items';
import { EmissionsComponent } from './emissions.component';
import { API, catalogDto, fuelsDto } from './emissions.fixtures';

describe('EmissionsComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<EmissionsComponent>;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(EmissionsComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles`).flush({ data: catalogDto(), meta: {} });
    http.expectOne(`${API}/reference/fuels`).flush({ data: fuelsDto(), meta: {} });
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('el título coincide con la etiqueta del menú («Cálculo de emisiones») y el subtítulo conserva «Guía de cálculo y vehículos de carga»', () => {
    expect(el().querySelector('h1')!.textContent).toBe('Cálculo de emisiones');
    expect(el().querySelector('h1')!.textContent).toBe(NAV_ITEMS.find((n) => n.path === '/calculo-emisiones')!.label);
    expect(el().querySelector('header.head p')!.textContent).toContain('Guía de cálculo y vehículos de carga');
    expect(el().textContent).toContain('cómo LoGyCO₂ calcula las emisiones de CO₂ del transporte de carga');
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('a[href^="#section-"]')).toBeNull();
  });

  it('cada sección es una tarjeta con nombre (h2 enlazado por aria-labelledby) y solo las de la pestaña activa están visibles', () => {
    const sections = Array.from(el().querySelectorAll<HTMLElement>('section.card'));

    expect(sections.map((s) => s.dataset['testid'])).toEqual(['section-vehicles', 'section-calculator', 'section-concepts', 'section-factor', 'section-formulas']);
    for (const section of sections) {
      const heading = el().querySelector(`#${section.getAttribute('aria-labelledby') ?? ''}`);
      expect(heading?.tagName).withContext(section.dataset['testid'] ?? '').toBe('H2');
    }
    expect(sections.map((s) => !s.closest('[hidden]'))).toEqual([true, false, false, false, false]);
  });

  describe('pestañas «Vehículos | Calculadora CO₂»', () => {
    const tabs = (): HTMLButtonElement[] => Array.from(el().querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const visible = (): string[] => Array.from(el().querySelectorAll<HTMLElement>('section.card')).filter((s) => !s.closest('[hidden]')).map((s) => s.dataset['testid']!);
    const CALCULATOR = ['section-calculator', 'section-concepts', 'section-factor', 'section-formulas'];

    it('es un tablist con las dos pestañas en orden, la primera activa, y un panel enlazado por aria-labelledby', () => {
      expect(el().querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe('Secciones de la guía de cálculo');
      expect(tabs().map((t) => t.textContent)).toEqual(['Vehículos', 'Calculadora CO₂']);
      expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
      expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1]);
      const panel = el().querySelector('[role="tabpanel"]')!;

      expect(panel.id).toBe(tabs()[0].getAttribute('aria-controls')!);
      expect(panel.getAttribute('aria-labelledby')).toBe(tabs()[0].id);
    });

    it('cada pestaña muestra solo sus secciones: la calculadora reúne el simulador, los conceptos, el factor y las fórmulas', () => {
      const expected = [['section-vehicles'], CALCULATOR];

      tabs().forEach((tab, i) => {
        tab.click();
        fixture.detectChanges();
        expect(visible()).withContext(tab.textContent!).toEqual(expected[i]);
        expect(el().querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe(tab.id);
      });
    });

    it('con el teclado: flechas, Inicio y Fin cambian de pestaña y mueven el foco', async () => {
      tabs()[0].focus();
      const press = (key: string): void => {
        (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        fixture.detectChanges();
      };

      press('ArrowRight');
      expect(visible()).toEqual(CALCULATOR);
      press('End');
      expect(visible()).toEqual(CALCULATOR);
      press('ArrowRight');
      expect(visible()).toEqual(['section-vehicles']); // vuelve al inicio
      press('ArrowLeft');
      expect(visible()).toEqual(CALCULATOR);
      press('Home');
      expect(visible()).toEqual(['section-vehicles']);
      await fixture.whenStable();
      expect(document.activeElement).toBe(tabs()[0]);
    });

    it('lo digitado en el simulador se conserva al cambiar de pestaña (las secciones siguen montadas)', () => {
      tabs()[1].click();
      fixture.detectChanges();
      const distance = el().querySelector<HTMLInputElement>('#sim-distance')!;
      distance.value = '123'; distance.dispatchEvent(new Event('input'));
      tabs()[0].click(); fixture.detectChanges();
      tabs()[1].click(); fixture.detectChanges();

      expect(el().querySelector<HTMLInputElement>('#sim-distance')!.value).toBe('123');
    });

    it('los iconos ⓘ de las fórmulas son botones con nombre accesible y se alcanzan con el teclado', () => {
      const infos = Array.from(el().querySelectorAll<HTMLButtonElement>('app-formulas .info'));

      expect(infos.length).toBe(3);
      for (const info of infos) {
        expect(info.tagName).toBe('BUTTON');
        expect(info.tabIndex).toBeGreaterThanOrEqual(0);
        expect(info.getAttribute('aria-label')).toMatch(/^Ayuda de la fórmula \d: /);
      }
    });
  });

  it('los componentes de cada sección están en la página', () => {
    for (const tag of ['app-vehicle-catalog', 'app-formulas', 'app-factor-card', 'app-emissions-simulator', 'app-key-concepts']) expect(el().querySelector(tag)).withContext(tag).not.toBeNull();
    expect(el().querySelector('[data-testid="section-calculator"] h2')!.textContent).toBe('Simula las emisiones de un recorrido');
  });

  it('«Conceptos clave» ofrece las tres preguntas', () => {
    const questions = Array.from(el().querySelectorAll('[data-testid="concept"] summary')).map((s) => s.textContent);

    expect(questions).toEqual(['¿Qué es el rendimiento del vehículo?', '¿Qué es el peso bruto vehicular (PBV)?', '¿Qué significa kg CO₂/gal?']);
    expect(el().textContent).toContain('No es la capacidad de carga útil');
    expect(el().textContent).toContain('kilómetros por metro cúbico (km/m³)');
  });

  it('usa los componentes de la plataforma: «Calcular» es el botón primario y la cabecera no lleva icono de camión', () => {
    expect(el().querySelector('[data-testid="simulate"]')!.classList).toContain('btn-primary');
    expect(el().querySelectorAll('app-card-head .ico').length).toBe(5);
    expect(el().querySelector('.head-ico')).toBeNull();
    expect(el().querySelector('header.head svg')).toBeNull();
    expect(el().querySelector('h1')!.parentElement!.parentElement!.firstElementChild).toBe(el().querySelector('h1')!.parentElement);
  });

  it('el CSS de la guía usa la paleta autorizada: tokens de marca, sin hexadecimales, sin --c-accent en los iconos y tintes solo al 20/40/60/80 %', () => {
    const own = Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').filter((c) => /section-|\.decoder|\.legend|\.errline|\.arch|\.frac|\.thumb/.test(c) || c.includes('minmax(min-content, 1fr)') || c.includes('clamp(32px, 4.4vh, 40px)'));
    const all = own.join('\n');

    expect(own.length).toBeGreaterThan(0);
    expect(all).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(all).toContain('--c-primary');
    expect(all).not.toMatch(/background[^;}]*--c-secondary/);
    expect(all).not.toMatch(/border[^;}]*--c-secondary/);
    expect(all).toMatch(/\.num[^{]*\{[^}]*--c-primary/);
    expect(all).toMatch(/\.tile[^{]*> app-glyph[^{]*\{[^}]*--c-primary/);
    expect(all).toContain('--c-head');
    const chip = own.find((c) => c.includes('clamp(32px, 4.4vh, 40px)'))!;
    expect(chip).toMatch(/\.ico[^{]*\{[^}]*var\(--c-primary\)/);
    expect(chip).not.toMatch(/\.ico[^{]*\{[^}]*--c-accent/);
    const percents = Array.from(all.matchAll(/color-mix\(in srgb, [^,]+ (\d+)%/g)).map((m) => Number(m[1]));
    expect(percents.length).toBeGreaterThan(5);
    for (const percent of percents) expect([20, 40, 60, 80]).withContext(`color-mix ${percent}%`).toContain(percent);
  });

  it('el selector de combustible del factor y el de la calculadora están sincronizados', () => {
    const pressed = (root: string): string[] => Array.from(el().querySelectorAll<HTMLButtonElement>(`${root} .seg button[aria-pressed="true"], ${root} .seg button[aria-checked="true"]`)).map((b) => b.textContent!.trim());

    expect(pressed('app-factor-card')).toEqual(['Diésel B2']);
    expect(pressed('app-emissions-simulator')).toEqual(['Diésel B2']);

    el().querySelector<HTMLButtonElement>('[data-testid="fuel-NATURAL_GAS"]')!.click();
    fixture.detectChanges();
    expect(pressed('app-emissions-simulator')).toEqual(['Gas natural']);
    expect(el().querySelector('label[for="sim-efficiency"]')!.textContent).toContain('km/m³');

    el().querySelector<HTMLButtonElement>('[data-testid="sim-fuel-GASOLINE_MOTOR"]')!.click();
    fixture.detectChanges();
    expect(pressed('app-factor-card')).toEqual(['Gasolina motor']);
    expect(el().querySelector('[data-testid="factor-name"]')!.textContent).toBe('Gasolina motor (sin mezcla)');
  });

  describe('cabe en la pantalla sin scroll en cada pestaña', () => {
    /** Zona de contenido a 1280×800 (menú lateral de 260 px, barra superior de 64 px y márgenes): 706 px. */
    const usable = (innerHeight: number): number => innerHeight - 94;
    let frame: HTMLElement;

    /** Imita el área de contenido del shell (`main` con scroll propio): así la tabla mide su alto igual que en la app, relativo a este marco y no a la ventana. */
    async function settle(height: number, width: number): Promise<void> {
      frame = document.createElement('main');
      frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        fixture.detectChanges();
      }
    }
    afterEach(() => frame?.remove());

    for (const [context, width] of [['espacio de empresa', 988], ['consola', 1180]] as const) {
      for (const innerHeight of [800, 1000]) {
        it(`${context}, ventana de ${innerHeight} px de alto: ninguna pestaña desborda`, async () => {
          await settle(usable(innerHeight), width);

          for (const tab of Array.from(el().querySelectorAll<HTMLButtonElement>('[role="tab"]'))) {
            tab.click();
            fixture.detectChanges();
            await new Promise((resolve) => setTimeout(resolve, 60));
            const top = frame.getBoundingClientRect().top;
            const bottom = Math.max(...Array.from(frame.querySelectorAll('.head, app-tab-strip, section.card')).filter((n) => !n.closest('[hidden]')).map((n) => n.getBoundingClientRect().bottom - top));
            const rows = el().querySelectorAll('app-vehicle-table tbody tr').length;

            console.info(`[fit ${context} ${innerHeight}px] ${tab.textContent}: scrollHeight ${frame.scrollHeight} <= alto útil ${frame.clientHeight}; contenido llega a ${Math.round(bottom)}; filas de vehículos ${rows}`);
            expect(frame.scrollHeight).withContext(`${tab.textContent} (scroll)`).toBeLessThanOrEqual(frame.clientHeight);
            expect(bottom).withContext(`${tab.textContent} (último elemento)`).toBeLessThanOrEqual(frame.clientHeight - 16);
          }
        });
      }
    }

    it('con un concepto abierto (la respuesta se despliega en línea) la calculadora sigue sin scroll', async () => {
      await settle(usable(800), 988);
      el().querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
      fixture.detectChanges();
      for (const concept of Array.from(el().querySelectorAll<HTMLDetailsElement>('[data-testid="concept"]'))) {
        concept.open = true;
        await new Promise((resolve) => setTimeout(resolve, 40));
        const top = frame.getBoundingClientRect().top;
        const bottom = Math.max(...Array.from(frame.querySelectorAll('section.card')).filter((n) => !n.closest('[hidden]')).map((n) => n.getBoundingClientRect().bottom - top));

        expect(frame.scrollHeight).toBeLessThanOrEqual(frame.clientHeight);
        expect(bottom).toBeLessThanOrEqual(frame.clientHeight - 16);
        concept.open = false;
      }
    });

    it('la tabla de vehículos muestra más filas en una ventana alta que en una baja, y nunca menos de cinco', async () => {
      const rowsAt = async (innerHeight: number): Promise<number> => {
        frame?.remove();
        await settle(usable(innerHeight), 988);

        return el().querySelectorAll('app-vehicle-table tbody tr').length;
      };
      const low = await rowsAt(800);
      const tall = await rowsAt(1200);

      expect(low).toBeGreaterThanOrEqual(5);
      expect(tall).toBeGreaterThanOrEqual(low);
    });

    it('ninguna pestaña tiene áreas con desplazamiento propio', () => {
      for (const node of Array.from(el().querySelectorAll<HTMLElement>('section.card, section.card *'))) {
        expect(getComputedStyle(node).overflowY).withContext(node.className || node.tagName).not.toMatch(/auto|scroll/);
      }
    });
  });
});

describe('EmissionsComponent: enlaces con ?tab=', () => {
  function open(tab: string | null): string[] {
    TestBed.configureTestingModule({ providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(tab === null ? {} : { tab }) } } }] });
    const http = TestBed.inject(HttpTestingController);
    signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
    const fixture = TestBed.createComponent(EmissionsComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles`).flush({ data: catalogDto(), meta: {} });
    http.expectOne(`${API}/reference/fuels`).flush({ data: fuelsDto(), meta: {} });
    fixture.detectChanges();

    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"][aria-selected="true"]')).map((t) => t.textContent!);
  }

  for (const tab of ['simulador', 'formulas', 'factores', 'conceptos', 'calculadora']) {
    it(`?tab=${tab} abre «Calculadora CO₂»`, () => expect(open(tab)).toEqual(['Calculadora CO₂']));
  }
  it('?tab=vehiculos abre «Vehículos»', () => expect(open('vehiculos')).toEqual(['Vehículos']));
  it('sin parámetro abre «Vehículos»', () => expect(open(null)).toEqual(['Vehículos']));
  it('un valor desconocido abre «Vehículos»', () => expect(open('otra')).toEqual(['Vehículos']));
});
