import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { DUPLICATES_URL, duplicateTripDto, duplicatesBody, possibleDuplicateDto } from '../../../testing/duplicates';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { AutoResolvedFacade } from './auto-resolved.facade';
import { measureAutoFit } from './auto-resolved.fit';
import { AutoResolvedLinkComponent } from './auto-resolved-link.component';


/** El evento `close` de un `<dialog>` llega en una tarea posterior a `close()`. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 25));

/**
 * Deja la maquetación estable antes de medir: la tipografía de la marca se carga al usarse por primera vez (font-display: swap) y, si llega a mitad de la
 * prueba, cambia el alto de las filas entre la medida del componente y la de la prueba; según el orden de la suite, ese cambio caía dentro o fuera de la espera.
 * Primero un cuadro (la maquetación pide las fuentes), luego `fonts.ready` (terminan de llegar) y otro cuadro (se repinta con ellas).
 */
async function layoutSettled(fixture: { detectChanges(): void }): Promise<void> {
  const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  fixture.detectChanges();
  await frame();
  await document.fonts?.ready;
  await frame();
}

/** CSS de los componentes ya compilado por Angular, sin los atributos de encapsulación ni saltos de línea. */
const componentCss = (marker: string): string =>
  Array.from(document.querySelectorAll('style'))
    .map((s) => (s.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' '))
    .filter((c) => c.includes(marker))
    .join('\n');


describe('AutoResolvedLinkComponent: «Resueltos automáticamente» en Cargas', () => {
  let fixture: ComponentFixture<AutoResolvedLinkComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const autoRequest = (): TestRequest => http.expectOne((r) => r.url === DUPLICATES_URL && r.params.get('resolution') === 'auto');
  const click = (selector: string, index = 0): void => {
    qa(selector)[index].click();
    fixture.detectChanges();
  };
  const autoItems = (count: number, overrides: (i: number) => Parameters<typeof possibleDuplicateDto>[0] = () => ({})) =>
    Array.from({ length: count }, (_, i) =>
      possibleDuplicateDto({
        id: `rep-${i + 1}`,
        rule: 'R3a',
        rule_label: 'Mismo viaje repetido',
        status: 'RESOLVED_DUPLICATE',
        a: duplicateTripDto({ id: `rep-${i + 1}`, trip_id: `V-${i + 1}`, file_name: 'carga_flota_abril_2025_version_final_corregida.xlsx', row_number: i + 2 }),
        b: duplicateTripDto({ id: `ancla-${i + 1}`, trip_id: `V-${i + 1}`, file_name: 'carga_flota_abril_2025_version_final_corregida.xlsx', row_number: i + 1 }),
        differences: [],
        evidence: { identical: false, auto: true, classification: 'SAME_PHYSICAL_TRIP', resolved_by: 'SYSTEM', vehicle_differs: { tipo_combustible: { anchor: 'DIESEL', this: 'GASOLINA' }, configuracion_vehiculo: { anchor: 'C3', this: 'C2' }, tipo_flota: { anchor: 'PROPIA', this: 'TERCERO' } }, notes: ['FUEL_CONFLICT_ANCHOR_FUEL_USED'] },
        ...overrides(i),
      }),
    );

  function render(): void {
    TestBed.configureTestingModule({ imports: [AutoResolvedLinkComponent], providers: [...provideTestApp()] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AutoResolvedLinkComponent);
    // El diálogo modal necesita estar en el documento.
    document.body.appendChild(el());
    fixture.detectChanges();
  }

  /** Carga el total, y con `open` abre el diálogo con la tabla. */
  function init(count: number, total = count, open = true): void {
    render();
    autoRequest().flush(duplicatesBody(autoItems(count), total, 10));
    fixture.detectChanges();

    if (open) click('[data-testid="auto-link"]');
  }

  afterEach(() => {
    jasmine.clock().uninstall();
    http?.match(() => true);
    el().remove();
  });

  it('pide solo resolution=auto y, sin repetidos resueltos, no dibuja nada (ni línea ni diálogo)', () => {
    render();
    http.expectNone((r) => r.url === DUPLICATES_URL && !r.params.has('resolution'));
    autoRequest().flush(duplicatesBody([], 0));
    fixture.detectChanges();

    expect(q('[data-testid="auto-link-line"]')).toBeNull();
    expect(q('[data-testid="auto-dialog"]')).toBeNull();
    expect(el().textContent!.trim()).toBe('');
  });

  it('con repetidos resueltos muestra una línea discreta con el total y el diálogo cerrado', () => {
    init(3, 271, false);

    expect(text('[data-testid="auto-link"]')).toBe('Ver los 271 repetidos que resolvimos por ti');
    expect(q('[data-testid="auto-dialog"]')).toBeNull();
  });

  it('con uno solo la línea va en singular', () => {
    init(1, 1, false);

    expect(text('[data-testid="auto-link"]')).toBe('Ver el repetido que resolvimos por ti');
  });

  it('el diálogo es de solo lectura: rotula cuál cuenta, no tiene acciones ni casillas y no pide ninguna lista de pendientes', () => {
    render();
    autoRequest().flush(
      duplicatesBody(
        [
          possibleDuplicateDto({
            id: 'rep-1',
            rule: 'R3a',
            rule_label: 'Mismo viaje repetido',
            status: 'RESOLVED_DUPLICATE',
            a: duplicateTripDto({ id: 'rep-1', file_name: 'repetido.xlsx' }),
            b: duplicateTripDto({ id: 'ancla', file_name: 'primero.xlsx' }),
            differences: [],
            evidence: { identical: false, auto: true, classification: 'SAME_PHYSICAL_TRIP', resolved_by: 'SYSTEM', vehicle_differs: { tipo_flota: { anchor: 'PROPIA', this: 'TERCERO' } }, notes: ['FUEL_CONFLICT_ANCHOR_FUEL_USED'] },
          }),
        ],
        9,
      ),
    );
    fixture.detectChanges();
    click('[data-testid="auto-link"]');

    expect(text('#auto-title')).toBe('Resueltos automáticamente');
    expect(text('#auto-intro')).toContain('No hay nada que decidir.');
    expect(qa('[data-testid="auto-row"]').length).toBe(1);
    expect(qa('[data-testid="auto-table"] thead th').map((th) => th.textContent!.trim())).toEqual(['Viaje que cuenta', 'Viaje repetido (no cuenta)', 'Qué difiere', 'Archivo', 'Detalle']);
    expect(text('[data-testid="auto-counted"]')).toContain('ABC123');
    expect(text('[data-testid="auto-counted"]')).toContain('Bogotá, D.C. → Medellín');
    expect(text('[data-testid="auto-repeated"]')).toBe('Fila 14');
    expect(qa('[data-testid="auto-chip"]').map((c) => c.textContent!.trim())).toEqual(['Flota']);
    expect(q('[data-testid="auto-note-chip"]')).not.toBeNull();
    expect(q('[data-testid="auto-file"]')!.getAttribute('title')).toContain('repetido.xlsx');
    expect(q('[data-testid="pair-select"]')).toBeNull();
    expect(q('[data-testid="action-same"]')).toBeNull();
    expect(q('[data-testid="action-different"]')).toBeNull();
    expect(q('[data-testid="action-pending"]')).toBeNull();
    expect(q('[data-testid="auto-detail"]')).toBeNull();
    expect(q('[data-testid="page-size"]')).toBeNull();
    expect(q('app-pager')).not.toBeNull();
  });

  it('el diálogo se abre como modal y «Cerrar» lo quita; la línea sigue ahí', async () => {
    init(2, 2);
    const dialog = q<HTMLDialogElement>('[data-testid="auto-dialog"]')!;

    await settle();
    expect(dialog.open).toBeTrue();
    click('[data-testid="auto-close"]');
    await settle();
    fixture.detectChanges();

    expect(q('[data-testid="auto-dialog"]')).toBeNull();
    expect(q('[data-testid="auto-link"]')).not.toBeNull();
  });

  it('una fila por viaje repetido: etiquetas de lo que difiere, archivo corto con el nombre completo en el title y sin botones de decisión', () => {
    init(3);

    expect(qa('[data-testid="auto-row"]').length).toBe(3);
    expect(qa('[data-testid="auto-chip"]').slice(0, 2).map((c) => c.textContent!.trim())).toEqual(['Combustible', 'Configuración']);
    expect(text('[data-testid="auto-chip-more"]')).toBe('+1');
    expect(q('[data-testid="auto-chip-more"]')!.getAttribute('title')).toBe('Flota');

    const file = q('[data-testid="auto-file"]')!;

    expect(file.textContent!.trim().length).toBeLessThanOrEqual(28);
    expect(file.textContent).toContain('…');
    expect(file.getAttribute('title')).toBe('carga_flota_abril_2025_version_final_corregida.xlsx');
    expect(qa('button').filter((b) => /mismo viaje|diferentes|pendiente/i.test(b.textContent ?? '')).length).toBe(0);
  });

  it('el detalle se abre a pedido con los dos registros, lo que difiere, los datos del vehículo y la nota de combustible; al cerrar el foco vuelve a la fila', async () => {
    init(2);
    click('[data-testid="auto-open"]', 1);

    const dialog = q<HTMLDialogElement>('[data-testid="auto-detail"]')!;

    await settle();
    expect(dialog.open).toBeTrue();
    expect(text('[data-testid="auto-detail-title"]')).toContain('ABC123');
    expect(text('[data-testid="auto-detail-why"]')).toContain('Cuenta el primer registro');
    expect(qa('[data-testid="auto-detail-table"] thead th').map((th) => th.textContent!.trim())).toEqual(['Dato', 'Viaje que cuenta', 'Viaje repetido (no cuenta)']);
    expect(qa('[data-testid="auto-detail-diff"]').length).toBe(3);
    expect(text('[data-testid="auto-detail-diff"]')).toContain('Combustible: primer registro «DIESEL», registro repetido «GASOLINA»');
    expect(text('[data-testid="auto-detail-note"]')).toContain('combustible del primer registro');
    expect(qa('[data-testid="auto-detail"] button').map((b) => b.textContent!.trim())).toEqual(['Cerrar']);

    click('[data-testid="auto-detail-close"]');
    await settle();
    fixture.detectChanges();
    await settle();
    expect(q('[data-testid="auto-detail"]')).toBeNull();
    expect(document.activeElement).toBe(qa('[data-testid="auto-open"]')[1]);
  });


  it('con 271 elementos el diálogo se ajusta al alto de la ventana: pide solo las filas que caben, no hay scroll interno y el paginador queda dentro de la ventana', async () => {
    init(10, 271);
    await layoutSettled(fixture);
    await new Promise((resolve) => setTimeout(resolve, 260));

    const fitted = measureAutoFit(el(), window.innerHeight, { scrollY: 0, reserve: 140 });

    expect(fitted).not.toBeNull();
    expect(fitted!).toBeGreaterThanOrEqual(5);
    expect(fitted!).toBeLessThanOrEqual(30);

    if (fitted !== 10) {
      const request = autoRequest();

      expect(request.request.params.get('page_size')).toBe(String(fitted));
      request.flush(duplicatesBody(autoItems(fitted!), 271, fitted!));
      await layoutSettled(fixture);
      await new Promise((resolve) => setTimeout(resolve, 260));
    }

    http.expectNone((r) => r.url === DUPLICATES_URL && r.params.get('resolution') === 'auto');
    expect(qa('[data-testid="auto-row"]').length).toBe(fitted!);
    expect(text('[data-testid="pager"] .info')).toContain('271');

    const pagerBottom = q('app-pager')!.getBoundingClientRect().bottom;

    console.info(`[fit cargas ${window.innerHeight}px] ${fitted} filas; el paginador termina en ${Math.round(pagerBottom)}`);

    // Con el mínimo de 5 filas una ventana muy baja puede no alcanzar (lo mismo que Viajes); con más filas el paginador siempre cabe.
    if (fitted! > 5) expect(pagerBottom).toBeLessThanOrEqual(window.innerHeight);

    const scrollable = qa('*').filter((node) => {
      const style = getComputedStyle(node);

      return !node.classList.contains('sr-only') && ['auto', 'scroll'].includes(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
    });

    // Con el mínimo de 5 filas una ventana muy baja puede desbordar (lo mismo que Viajes); con más filas no hay scroll.
    if (fitted! > 5) expect(scrollable.map((n) => n.className || n.tagName)).toEqual([]);
  });

  it('en ventanas de 700, 800, 1000 y 1200 px de alto el paginador queda dentro de la ventana con las filas que se calculan, y hay más filas cuanto más alta es', async () => {
    // El reloj es de la prueba: el ajuste con espera del componente (a la altura real de la ventana) no se cuela entre las alturas simuladas.
    jasmine.clock().install();
    init(10, 271);
    await layoutSettled(fixture);
    const facade = TestBed.inject(AutoResolvedFacade);
    const rowsByHeight: number[] = [];

    for (const viewport of [700, 800, 1000, 1200]) {
      const fitted = measureAutoFit(el(), viewport, { scrollY: 0, reserve: 140 })!;

      facade.applyFit(fitted);

      if (fitted !== facade.list.data()?.items.length) autoRequest().flush(duplicatesBody(autoItems(fitted), 271, fitted));

      fixture.detectChanges();
      rowsByHeight.push(fitted);

      const pagerBottom = q('app-pager')!.getBoundingClientRect().bottom;

      console.info(`[fit cargas ${viewport}px] ${fitted} filas; el paginador termina en ${Math.round(pagerBottom)}`);
      expect(qa('[data-testid="auto-row"]').length).withContext(`${viewport}px`).toBe(fitted);
      expect(pagerBottom).withContext(`${viewport}px: el paginador cabe`).toBeLessThanOrEqual(viewport);
    }

    expect(rowsByHeight).toEqual([...rowsByHeight].sort((a, b) => a - b));
    expect(rowsByHeight[3]).toBeGreaterThan(rowsByHeight[0]);
    expect(rowsByHeight.every((n) => n >= 5 && n <= 30)).toBeTrue();
  });

  it('no pide otra página cuando todo ya cabe', async () => {
    init(3);
    await layoutSettled(fixture);
    await new Promise((resolve) => setTimeout(resolve, 260));

    http.expectNone((r) => r.url === DUPLICATES_URL && r.params.get('resolution') === 'auto');
  });

  it('el CSS usa solo tokens y no tiene scroll interno', () => {
    init(1);
    const css = [componentCss('.c-counted'), componentCss('dialog.dialog')].join('\n');

    expect(css).toContain('.c-counted');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
    expect(css).not.toMatch(/rgb\(/);
    expect(css).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
  });
});

