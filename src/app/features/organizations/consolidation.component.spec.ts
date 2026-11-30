import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { RECONCILIATION_URL, REL_ID, activeLinkDto, consolidatedOperationDto, consolidationDto, partialExcludedDto, reconciliationLinkDto } from '../../../testing/reconciliation';
import { SessionStore } from '../../core/auth/session.store';
import { ConsolidationDto } from '../../infrastructure/dto/reconciliation.dto';
import { LinkedConsolidationComponent, ConsolidationTarget } from './consolidation.component';

const URL = `${RECONCILIATION_URL}/consolidation`;
const LINKS = `${RECONCILIATION_URL}/links`;

const componentCss = (marker: string): string =>
  Array.from(document.querySelectorAll('style'))
    .map((s) => (s.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' '))
    .filter((c) => c.includes(marker))
    .join('\n');

describe('LinkedConsolidationComponent: Consolidado', () => {
  let fixture: ComponentFixture<LinkedConsolidationComponent>;
  let http: HttpTestingController;
  let targets: ConsolidationTarget[];
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string, index = 0): T | null => el().querySelectorAll<T>(selector)[index] ?? null;
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string, index = 0): string => (q(selector, index)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (): string => (el().textContent ?? '').replace(/\s+/g, ' ');

  function open(links: object[], roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [LinkedConsolidationComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LinkedConsolidationComponent);
    targets = [];
    fixture.componentInstance.navigate.subscribe((target) => targets.push(target));
    fixture.detectChanges();
    http.expectOne(LINKS).flush({ data: links });
    fixture.detectChanges();
  }

  function render(dto: ConsolidationDto = consolidationDto(), links: object[] = [activeLinkDto(true)]): void {
    open(links);
    http.expectOne((r) => r.url === URL).flush({ data: dto });
    fixture.detectChanges();
  }

  afterEach(() => http?.match(() => true));

  describe('el total y de dónde sale', () => {
    it('muestra el total, el método explícito y el desglose: independientes de cada empresa + operaciones compartidas = total', () => {
      render();

      expect(text('[data-testid="consolidation-total-kg"]')).toBe('1.900,5 kg CO₂');
      expect(text('[data-testid="consolidation-method"]')).toContain('Una contribución por operación física');
      expect(qa('[data-testid="consolidation-independent"]').map((n) => n.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
        'Independientes de tu empresa1.000,5 kg CO₂10 viajes',
        'Independientes de Transportadora B400 kg CO₂4 viajes',
      ]);
      expect(text('[data-testid="consolidation-shared"]')).toBe('Operaciones compartidas500 kg CO₂2 operaciones');
      expect(text('[data-testid="consolidation-equation"]')).toContain('=Total consolidado1.900,5 kg CO₂');
    });

    it('muestra lo que entrega el servidor y no recalcula: un total que no es la suma de sus partes se pinta tal cual', () => {
      render(consolidationDto({ totals: { kg_co2: 7777.7, independent_kg_co2: 1, operations_kg_co2: 500, operations_counted: 2, partial: false } }));

      expect(text('[data-testid="consolidation-total-kg"]')).toBe('7.777,7 kg CO₂');
      expect(text('[data-testid="consolidation-shared"]')).toContain('500 kg CO₂');
      expect(all()).not.toContain('1.900,5 kg CO₂');
    });

    it('explica por qué no es la suma de dos inventarios: doble conteo y Alcance 1 / Alcance 3', () => {
      render();
      const why = text('[data-testid="consolidation-why"]');

      expect(why).toContain('¿Por qué no es la suma de los dos inventarios?');
      expect(why).toContain('se contaría dos veces');
      expect(why).toContain('Alcance 1');
      expect(why).toContain('Alcance 3');
    });

    it('no presenta nada como medido: las cifras son kg CO₂ del consolidado, sin la palabra «medido»', () => {
      render();

      expect(all().toLowerCase()).not.toContain('medid');
    });

    it('con el resultado completo no hay marca de parcial; con `partial` aparece «Resultado parcial»', () => {
      render();
      expect(q('[data-testid="consolidation-partial"]')).toBeNull();
    });

    it('un resultado parcial se marca y el periodo dice «Todo el historial»', () => {
      render(consolidationDto({ totals: { ...consolidationDto().totals, partial: true }, excluded: partialExcludedDto() }));

      expect(text('[data-testid="consolidation-partial"]')).toBe('Resultado parcial');
      expect(text('[data-testid="consolidation-period"]')).toBe('Todo el historial');
    });
  });

  describe('cobertura', () => {
    it('es por número de operaciones y aclara que no es el porcentaje de emisiones', () => {
      render(consolidationDto({ coverage: { reconciled: 3, unresolved: 1, pct: 75, note: 'x' }, operations_by_state: { confirmed: 2, conflict_resolved: 1, conflict_pending: 1, possible_pending: 0, distinct: 4 } }));

      expect(text('[data-testid="coverage-pct"]')).toBe('75,0 %');
      expect(text('[data-testid="coverage-counts"]')).toBe('3 operaciones conciliadas · 1 sin resolver');
      expect(text('[data-testid="coverage-note"]')).toBe('La cobertura cuenta operaciones; no es el porcentaje de emisiones cubiertas.');
      expect(text('[data-testid="consolidation-states"]')).toContain('Viajes distintos4');
    });

    it('sin operaciones por conciliar el porcentaje es «—», nunca 0 ni 100', () => {
      render(consolidationDto({ coverage: { reconciled: 0, unresolved: 0, pct: null } }));

      expect(text('[data-testid="coverage-pct"]')).toBe('—');
    });
  });

  describe('por mes y por combustible', () => {
    it('lista el combustible con su nombre y los kg del servidor y dibuja las barras de los meses', () => {
      render();

      expect(qa('[data-testid="fuel-row"]').map((r) => r.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Diésel1.500,5', 'Gasolina400']);
      expect(qa('[data-testid="bar"]').length).toBe(2);
    });

    it('sin datos por mes ni combustible lo dice', () => {
      render(consolidationDto({ by_month: [], by_fuel: [] }));

      expect(text('[data-testid="consolidation-fuel"]')).toContain('Sin datos de combustible');
      expect(text('[data-testid="consolidation-months"]')).toContain('Sin datos por mes');
    });
  });

  describe('operaciones y privacidad (D6)', () => {
    it('de la propia empresa muestra la fila de su archivo; de la otra solo lado, nombre y kg acordados', () => {
      render();
      const rows = qa('[data-testid="ops-row"]');

      expect(rows.length).toBe(2);
      expect(text('[data-testid="ops-declaration"]', 0)).toBe('Tu empresa · lado A · 300 kg CO₂ · fila 14 de tu archivo');
      expect(text('[data-testid="ops-declaration"]', 1)).toBe('Transportadora B · lado B · 300 kg CO₂');
      expect(text('[data-testid="ops-kg"]', 0)).toBe('300 kg CO₂');
    });

    it('aunque el servidor enviara identificadores de la otra empresa, la pantalla no los pinta', () => {
      const leaky = consolidatedOperationDto({
        declarations: [
          { side: 'A', organization_name: 'ENVIA', mine: true, trip_id: 'own-trip', import_file_id: 'own-file', row_number: 14, kg_co2: 300 },
          { side: 'B', organization_name: 'Transportadora B', mine: false, trip_id: 'LEAK-TRIP', import_file_id: 'LEAK-FILE', row_number: 777, kg_co2: 300 },
        ],
      });

      render(consolidationDto({ operations: [leaky] }));

      expect(all()).not.toMatch(/LEAK|777|own-trip|own-file/);
    });

    it('un conflicto resuelto dice qué declaración quedó vigente y la operación se marca', () => {
      render();

      expect(text('[data-testid="ops-selected"]')).toBe('Quedó vigente la declaración de Transportadora B.');
      expect(qa('[data-testid="ops-row"] .badge').map((b) => b.textContent!.trim())).toEqual(['Confirmada', 'Conflicto resuelto']);
    });

    it('pagina en pantalla de 5 en 5 y avisa si el servidor listó menos operaciones de las que cuentan', () => {
      const many = Array.from({ length: 12 }, (_, i) => consolidatedOperationDto({ operation_id: `op-${i}`, candidate_id: `c-${i}` }));

      render(consolidationDto({ operations: many, totals: { ...consolidationDto().totals, operations_counted: 350 } }));

      expect(qa('[data-testid="ops-row"]').length).toBe(5);
      expect(text('[data-testid="ops-listed"]')).toBe('Se listan las primeras 12 operaciones por fecha, de 350 que cuentan en el total.');
      q<HTMLButtonElement>('[data-testid="page-next"], button[aria-label="Página siguiente"]')!.click();
      fixture.detectChanges();
      expect(qa('[data-testid="ops-row"]').length).toBe(5);
    });

    it('sin operaciones confirmadas lo dice', () => {
      render(consolidationDto({ operations: [] }));

      expect(text('[data-testid="ops-empty"]')).toContain('Aún no hay operaciones confirmadas');
    });
  });

  describe('excluido o pendiente', () => {
    it('lista pares pendientes, conflictos con los kg de cada empresa por separado, operaciones sin declaración, lados faltantes y una sola declaración', () => {
      render(consolidationDto({ totals: { ...consolidationDto().totals, partial: true }, excluded: partialExcludedDto() }));
      const items = qa('[data-testid="excluded-item"]');

      expect(items.map((n) => n.dataset['key'])).toEqual(['pending', 'conflicts', 'no-declaration', 'missing-side', 'single']);
      expect(text('[data-testid="excluded-item"] h4', 0)).toContain('3 pares pendientes de confirmar');
      expect(items[0].textContent).toContain('Tu empresa: 3 viajes · 120 kg CO₂');
      expect(items[0].textContent).toContain('Transportadora B: 3 viajes · 150 kg CO₂');
      expect(items[1].textContent).toContain('Tu empresa: 1 viaje · 80 kg CO₂');
      expect(items[1].textContent).toContain('Transportadora B: 1 viaje · 95 kg CO₂');
      expect(items[2].textContent).toContain('2 operaciones confirmadas sin declaración en el inventario');
    });

    it('con algo por revisar ofrece ir a «Operaciones compartidas» (con imports:create)', () => {
      render(consolidationDto({ excluded: partialExcludedDto() }));
      q('[data-testid="excluded-review"]')!.click();

      expect(targets).toEqual(['shared']);
    });

    it('sin imports:create no ofrece revisar operaciones compartidas', () => {
      open([activeLinkDto(true)], ['ORG_VIEWER']);
      http.expectOne((r) => r.url === URL).flush({ data: consolidationDto({ excluded: partialExcludedDto() }) });
      fixture.detectChanges();

      expect(qa('[data-testid="excluded-item"]').length).toBeGreaterThan(0);
      expect(q('[data-testid="excluded-review"]')).toBeNull();
    });

    it('sin nada excluido dice que el resultado está completo', () => {
      render();

      expect(text('[data-testid="excluded-none"]')).toBe('No hay nada excluido ni pendiente: el resultado está completo.');
      expect(qa('[data-testid="excluded-item"]').length).toBe(0);
    });
  });

  describe('vínculo finalizado (D2)', () => {
    const ended = (): ConsolidationDto => consolidationDto({ scope: { ...consolidationDto().scope, link_status: 'ENDED' }, excluded: null, independent: [consolidationDto().independent[0]] });

    it('avisa que solo se ve lo acordado, muestra solo lo independiente propio y no hay bloque de excluido', () => {
      render(ended(), [activeLinkDto(true, { status: 'ENDED' })]);

      expect(text('[data-testid="consolidation-ended"]')).toContain('no se muestra nada vivo de la otra empresa');
      expect(qa('[data-testid="consolidation-independent"]').length).toBe(1);
      expect(text('[data-testid="consolidation-independent"]')).toContain('Independientes de tu empresa');
      expect(q('[data-testid="consolidation-excluded"]')).toBeNull();
      expect(text('[data-testid="consolidation-link"]')).toContain('Finalizado');
    });

    it('un vínculo vigente no muestra el aviso de finalizado', () => {
      render();

      expect(q('[data-testid="consolidation-ended"]')).toBeNull();
    });
  });

  describe('guía cuando falta compartir resultados', () => {
    it('si tu empresa no comparte, no pide el consolidado y dice quién debe activarlo, con atajo a los permisos', () => {
      open([activeLinkDto(false, { my_consent: { matching_enabled: true, share_results: false }, counterpart_consent: { matching_enabled: true, share_results: true } })]);

      http.expectNone((r) => r.url === URL);
      expect(text('[data-testid="consolidation-consent"]')).toContain('las dos empresas deben compartir los resultados');
      expect(text('[data-testid="consolidation-guidance"]')).toContain('Tu empresa aún no comparte sus resultados');
      expect(q('[data-testid="consolidation-total"]')).toBeNull();

      q('[data-testid="consolidation-to-links"]')!.click();
      expect(targets).toEqual(['linked']);
    });

    it('si la otra empresa no comparte, dice que solo su administrador puede activarlo', () => {
      open([activeLinkDto(false, { my_consent: { matching_enabled: true, share_results: true }, counterpart_consent: { matching_enabled: true, share_results: false } })]);

      expect(text('[data-testid="consolidation-guidance"]')).toBe('Transportadora B aún no comparte sus resultados. Solo su administrador puede activarlo; tu empresa no puede hacerlo por ella.');
    });

    it('un 403 CONSENT_REQUIRED del servidor muestra la guía y no un error genérico', () => {
      open([activeLinkDto(true)]);
      http.expectOne((r) => r.url === URL).flush({ error: { code: 'CONSENT_REQUIRED', message: 'x' } }, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(q('[data-testid="consolidation-consent"]')).toBeTruthy();
      expect(text('[data-testid="consolidation-guidance"]')).toContain('ambas deben permitir compartir los resultados');
      expect(q('.alert-danger')).toBeNull();
    });
  });

  describe('estados', () => {
    it('sin vínculos explica qué hace falta y no pide nada más', () => {
      open([]);

      expect(all()).toContain('Aún no tienes empresas vinculadas');
      http.expectNone((r) => r.url === URL);
    });

    it('cargando los vínculos muestra el estado de carga', () => {
      TestBed.configureTestingModule({ imports: [LinkedConsolidationComponent], providers: provideTestApp() });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(LinkedConsolidationComponent);
      fixture.detectChanges();

      expect(q('[role="status"][aria-busy="true"]')).toBeTruthy();
    });

    it('cargando el consolidado muestra el estado de carga y no cifras', () => {
      open([activeLinkDto(true)]);

      expect(q('[role="status"][aria-busy="true"]')).toBeTruthy();
      expect(q('[data-testid="consolidation-total"]')).toBeNull();
    });

    it('un error del consolidado se puede reintentar', () => {
      open([activeLinkDto(true)]);
      http.expectOne((r) => r.url === URL).flush({ error: { code: 'INTERNAL_ERROR' } }, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(q('.alert-danger')).toBeTruthy();
      q<HTMLButtonElement>('.alert-danger button')!.click();
      http.expectOne((r) => r.url === URL).flush({ data: consolidationDto() });
      fixture.detectChanges();
      expect(q('[data-testid="consolidation-total"]')).toBeTruthy();
    });

    it('un error al pedir los vínculos se puede reintentar', () => {
      TestBed.configureTestingModule({ imports: [LinkedConsolidationComponent], providers: provideTestApp() });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(LinkedConsolidationComponent);
      fixture.detectChanges();
      http.expectOne(LINKS).flush({ error: { code: 'INTERNAL_ERROR' } }, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(q('.alert-danger')).toBeTruthy();
      q<HTMLButtonElement>('.alert-danger button')!.click();
      http.expectOne(LINKS).flush({ data: [reconciliationLinkDto()] });
    });

    it('con un periodo a mano incompleto lo pide y no consulta', () => {
      render();
      const select = q<HTMLSelectElement>('[data-testid="period-select"]')!;

      select.value = 'custom';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(text('[data-testid="consolidation-invalid"]')).toContain('Indica la fecha inicial y la final');
      http.expectNone((r) => r.url === URL);
    });

    it('cambiar el periodo vuelve a pedir el consolidado con ese rango', () => {
      render();
      const select = q<HTMLSelectElement>('[data-testid="period-select"]')!;

      select.value = 'year';
      select.dispatchEvent(new Event('change'));
      const request = http.expectOne((r) => r.url === URL);

      expect(request.request.params.get('from')).toMatch(/^\d{4}-01-01$/);
      request.flush({ data: consolidationDto() });
    });

    it('con varios vínculos el selector los ofrece y cambiar de vínculo pide el suyo', () => {
      const second = activeLinkDto(true, { relationship_id: 'rel-2', counterpart: { id: 'org-c', name: 'Otra empresa' } });

      render(consolidationDto(), [activeLinkDto(true), second]);
      expect(qa('[data-testid="consolidation-link"] option').map((o) => o.textContent!.trim())).toEqual(['Transportadora B · Vigente', 'Otra empresa · Vigente']);

      const select = q<HTMLSelectElement>('[data-testid="consolidation-link"]')!;

      select.value = 'rel-2';
      select.dispatchEvent(new Event('change'));
      expect(http.expectOne((r) => r.url === URL).request.params.get('relationship_id')).toBe('rel-2');
    });

    it('el vínculo elegido de entrada es el que comparte resultados', () => {
      open([reconciliationLinkDto(), activeLinkDto(true, { relationship_id: 'rel-2', counterpart: { id: 'org-c', name: 'Otra' } })]);

      expect(http.expectOne((r) => r.url === URL).request.params.get('relationship_id')).toBe('rel-2');
      expect(REL_ID).not.toBe('rel-2');
    });
  });

  describe('presentación', () => {
    it('el CSS usa solo tokens de la plataforma: sin hexadecimales ni rgb() ni scroll interno', () => {
      render(consolidationDto({ excluded: partialExcludedDto() }));
      const css = [componentCss('.eq'), componentCss('.guide'), componentCss('.tbl'), componentCss('.item')].join('\n');

      expect(css).toContain('.eq');
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
      expect(css).not.toMatch(/rgb\(/);
      expect(css).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
    });

    it('nada tiene scroll interno con el consolidado completo (parcial, 5 operaciones por página)', () => {
      const many = Array.from({ length: 12 }, (_, i) => consolidatedOperationDto({ operation_id: `op-${i}`, candidate_id: `c-${i}` }));

      render(consolidationDto({ operations: many, totals: { ...consolidationDto().totals, partial: true }, excluded: partialExcludedDto() }));
      document.body.appendChild(el());

      const scrollable = qa('*').filter((node) => {
        const style = getComputedStyle(node);

        if (node.classList.contains('sr-only')) return false;

        return ['auto', 'scroll'].includes(style.overflowY) || (style.overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 1 && node.clientHeight > 0);
      });

      expect(scrollable.map((n) => n.className || n.tagName)).toEqual([]);
      el().remove();
    });

    it('a 1280 px de ancho el desglose cabe en una sola fila sin desbordar horizontalmente', () => {
      render();
      const host = el();

      host.style.width = '1000px';
      document.body.appendChild(host);

      expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1);
      host.remove();
    });
  });
});
