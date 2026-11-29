import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { ReportRow } from '../../domain/models/reports';
import { Granularity } from '../../domain/models/granularity';
import { CountUpComponent } from './count-up.component';
import { ReportsChartComponent } from './reports-chart.component';
import { REDUCED_MOTION } from './reports-motion';

const row = (i: number, over: Partial<ReportRow> = {}): ReportRow =>
  ({ key: `k${i}`, label: `p${i + 1}`, start: '', end: '', partial: false, empty: false, groups: null, kgCo2: 100 + i * 10, tCo2: 0.1, trips: 3, distanceKm: 250, tripsWithDistance: 3, ...over }) as ReportRow;
const series = (n: number, over: (i: number) => Partial<ReportRow> = () => ({})): ReportRow[] => Array.from({ length: n }, (_, i) => row(i, over(i)));

@Component({
  imports: [ReportsChartComponent],
  template: `<div style="width: 760px; height: 360px; display: flex; flex-direction: column"><app-reports-chart style="flex: 1 1 0; min-height: 0" [rows]="rows()" [totalKg]="total()" [granularity]="granularity()" periodText="ene 2026 – dic 2026" /></div>`,
})
class HostComponent {
  readonly rows = signal<readonly ReportRow[]>(series(12));
  readonly total = signal(2000);
  readonly granularity = signal<Granularity>('month');
}

describe('ReportsChartComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (s: string): HTMLElement | null => el().querySelector<HTMLElement>(s);
  const qa = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();
    }
  };
  const mount = async (rows: readonly ReportRow[] = series(12), reduced = true, total = 2000): Promise<HostComponent> => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [{ provide: REDUCED_MOTION, useValue: () => reduced }] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.rows.set(rows);
    fixture.componentInstance.total.set(total);
    document.body.appendChild(el());
    fixture.detectChanges();
    await settle();

    return fixture.componentInstance;
  };

  afterEach(() => el()?.remove());

  it('se dibuja del tamaño de su caja (no un viewBox fijo que encoge el texto) y deja el texto de los ejes en 12 px o más', async () => {
    await mount();

    const svg = q('[data-testid="chart-svg"]') as unknown as SVGSVGElement;
    const box = svg.parentElement!.getBoundingClientRect();

    expect(Number(svg.getAttribute('width'))).toBe(Math.round(box.width));
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
    expect(Number(svg.getAttribute('height'))).toBeGreaterThan(200);
    qa('[data-testid="chart-tick"], [data-testid="chart-xlabel"]').forEach((t) => expect(parseFloat(getComputedStyle(t).fontSize)).toBeGreaterThanOrEqual(12));
  });

  it('hasta 40 periodos: una barra por periodo con dato, la del pico resaltada y los rótulos de pico y último', async () => {
    await mount(series(12, (i) => (i === 5 ? { empty: true, kgCo2: 0, trips: 0, tripsWithDistance: 0 } : {})));

    expect(qa('[data-testid="chart-bar"]').length).toBe(11);
    expect(qa('[data-testid="chart-bar"].peak').length).toBe(1);
    expect(qa('[data-testid="chart-note"]').map((n) => n.textContent)).toEqual(['Mín. 100', 'Pico · Último 210']);
    expect(q('[data-testid="chart-avg"]')).toBeTruthy();
    expect(q('[data-testid="chart-facts"]')!.textContent).toContain('Pico');
    expect(q('[data-testid="chart-sub"]')!.textContent).toContain('Serie mensual · 12 periodos · ene 2026 – dic 2026');
  });

  it('más de 40 periodos: área con línea suave (sin barras), etiquetas del eje X dispersas y sin solaparse', async () => {
    await mount(series(366, (i) => ({ label: `día ${i + 1}`, kgCo2: 100 + ((i * 37) % 900) })));

    expect(qa('[data-testid="chart-bar"]').length).toBe(0);
    expect(qa('[data-testid="chart-line"]').length).toBe(1);

    const labels = qa('[data-testid="chart-xlabel"]');

    expect(labels.length).toBeLessThan(40);
    expect(labels[labels.length - 1].textContent).toBe('día 366');

    const rects = labels.map((l) => l.getBoundingClientRect());

    for (let i = 1; i < rects.length; i++) expect(rects[i].left).toBeGreaterThanOrEqual(rects[i - 1].right - 0.5);
  });

  it('un solo periodo: una barra ancha, sin promedio ni mínimo, y el rótulo reúne pico y último', async () => {
    await mount(series(1), true, 100);

    expect(qa('[data-testid="chart-bar"]').length).toBe(1);
    expect(q('[data-testid="chart-avg"]')).toBeNull();
    expect(qa('[data-testid="chart-note"]').map((n) => n.textContent)).toEqual(['Pico · Último 100']);
  });

  it('sin viajes en ningún periodo: mensaje claro en lugar de un gráfico vacío', async () => {
    await mount(series(3, () => ({ empty: true, kgCo2: 0, trips: 0, tripsWithDistance: 0 })), true, 0);

    expect(q('[data-testid="chart-none"]')!.textContent).toContain('Sin viajes en este rango');
    expect(q('[data-testid="chart-svg"]')).toBeNull();
  });

  it('el globo muestra kg CO₂, viajes, km y participación con formato es-CO al pasar el puntero y se oculta al salir', async () => {
    await mount(series(4, (i) => ({ kgCo2: 500 * (i + 1), trips: 1000 * (i + 1), distanceKm: 12345.6 })), true, 5000);

    const svg = q('[data-testid="chart-svg"]')!;
    const r = svg.getBoundingClientRect();

    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: r.right - 30, clientY: r.top + 80, bubbles: true }));
    fixture.detectChanges();

    const tip = q('[data-testid="chart-tip"]')!;

    expect(tip.classList.contains('show')).toBeTrue();
    expect(tip.textContent).toContain('p4');
    expect(tip.textContent).toContain('2.000 kg CO₂');
    expect(tip.textContent).toContain('4.000');
    expect(tip.textContent).toContain('12.346 km');
    expect(tip.textContent).toContain('40 %');
    expect(q('.bar.on')).toBeTruthy();
    expect(qa('.bar.dim').length).toBe(3);

    svg.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    fixture.detectChanges();
    expect(tip.classList.contains('show')).toBeFalse();
    expect(q('.bar.on')).toBeNull();
  });

  it('con el teclado: foco en el último periodo, flechas, Inicio, Fin y Escape; lo anuncia con aria-live', async () => {
    await mount(series(5));

    const svg = q('[data-testid="chart-svg"]') as unknown as SVGSVGElement;
    const press = (key: string): void => {
      svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };

    svg.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(q('[data-testid="chart-live"]')!.textContent).toContain('p5: 140 kg CO₂');
    press('ArrowLeft');
    expect(q('[data-testid="chart-live"]')!.textContent).toContain('p4: 130 kg CO₂');
    press('Home');
    expect(q('[data-testid="chart-live"]')!.textContent).toContain('p1');
    press('ArrowLeft');
    expect(q('[data-testid="chart-live"]')!.textContent).toContain('p1');
    press('End');
    expect(q('[data-testid="chart-live"]')!.textContent).toContain('p5');
    press('Escape');
    expect(q('[data-testid="chart-tip"]')!.classList.contains('show')).toBeFalse();
    expect(svg.getAttribute('tabindex')).toBe('0');
  });

  it('accesibilidad: resumen en el aria-label, tabla alternativa con todos los periodos y leyenda con el periodo parcial', async () => {
    await mount(series(3, (i) => (i === 0 ? { partial: true } : {})));

    expect(q('[data-testid="chart-svg"]')!.getAttribute('aria-label')).toContain('3 periodos');
    expect(qa('[data-testid="chart-table"] tbody tr').length).toBe(3);
    expect(q('[data-testid="chart-table"] thead th')!.textContent).toBe('Periodo');
    expect(q('[data-testid="chart-legend-partial"]')).toBeTruthy();
    expect(q('.bar.partial')).toBeTruthy();
  });

  describe('movimiento', () => {
    it('con movimiento reducido no hay clases de entrada ni de deslizamiento y el estado final está de inmediato', async () => {
      const host = await mount(series(6), true);

      expect(el().querySelector('app-reports-chart')!.classList.contains('still')).toBeTrue();
      expect(q('.enter-a, .enter-b, .morph')).toBeNull();
      host.rows.set(series(6, () => ({ kgCo2: 900 })));
      fixture.detectChanges();
      expect(q('.enter-a, .enter-b, .morph')).toBeNull();
      expect(qa('[data-testid="chart-bar"]').length).toBe(6);
    });

    it('con movimiento: entra al primer dibujo y al cambiar de forma, y se desliza (sin entrada) si solo cambian los valores', async () => {
      const host = await mount(series(6), false);

      expect(q('.enter-a, .enter-b')).toBeTruthy();
      expect(qa('[data-testid="chart-bar"]')[2].style.animationDelay).toBe('72ms');

      host.rows.set(series(6, () => ({ kgCo2: 900 })));
      fixture.detectChanges();
      expect(q('.morph')).toBeTruthy();
      expect(q('.enter-a, .enter-b')).toBeNull();

      host.rows.set(series(9));
      fixture.detectChanges();
      expect(q('.enter-a, .enter-b')).toBeTruthy();
    });

    it('un cambio de tamaño no reinicia la animación: la clase de entrada no cambia', async () => {
      await mount(series(30), false);

      const before = q('.enter-a, .enter-b')!.getAttribute('class');

      el().firstElementChild!.setAttribute('style', 'width: 520px; height: 300px; display: flex; flex-direction: column');
      await settle();
      expect(q('.enter-a, .enter-b')!.getAttribute('class')).toBe(before);
    });
  });
});

describe('CountUpComponent', () => {
  @Component({ imports: [CountUpComponent], template: `<span id="v"><app-count-up [value]="value()" [format]="fmt" /></span>` })
  class CountHost {
    readonly value = signal(1500);
    readonly fmt = (n: number): string => `${Math.round(n)} kg`;
  }

  const visible = (fixture: ComponentFixture<CountHost>): string => (fixture.nativeElement as HTMLElement).querySelector('span[aria-hidden]')!.textContent ?? '';

  it('con movimiento reducido muestra la cifra final desde el primer pintado y al cambiar', () => {
    TestBed.configureTestingModule({ providers: [{ provide: REDUCED_MOTION, useValue: () => true }] });

    const fixture = TestBed.createComponent(CountHost);

    fixture.detectChanges();
    expect(visible(fixture)).toBe('1500 kg');
    fixture.componentInstance.value.set(40);
    fixture.detectChanges();
    expect(visible(fixture)).toBe('40 kg');
    expect((fixture.nativeElement as HTMLElement).querySelector('.sr-only')!.textContent).toBe('40 kg');
  });

  it('con movimiento termina exactamente en el valor final (se prueba el estado final, no los cuadros)', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: REDUCED_MOTION, useValue: () => false }] });

    const fixture = TestBed.createComponent(CountHost);

    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.sr-only')!.textContent).toBe('1500 kg');
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(visible(fixture)).toBe('1500 kg');
  });
});
