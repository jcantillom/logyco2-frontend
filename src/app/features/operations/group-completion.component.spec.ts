import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { COMPLETIONS_URL, groupsBody, municipalityApplyDto, municipalityGroupDto, municipalityPreviewDto, vehicleGroupDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { GroupCompletionComponent } from './group-completion.component';
import { GroupCompletionFacade } from './group-completion.facade';

describe('GroupCompletionComponent', () => {
  let fixture: ComponentFixture<GroupCompletionComponent>;
  let http: HttpTestingController;
  let facade: GroupCompletionFacade;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const input = (code: string): HTMLInputElement => q<HTMLInputElement>(`[data-testid="group-km-${code}"]`)!;
  const groups = (): TestRequest => http.expectOne((r) => r.url === `${COMPLETIONS_URL}/groups`);
  const codes = (n: number): string[] => Array.from({ length: n }, (_, i) => String(i + 1).padStart(5, '0'));

  function type(target: HTMLInputElement, value: string): void {
    target.value = value;
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function init(roles: string[] = ['ORG_ANALYST'], kind: 'municipality' | 'vehicle' = 'municipality'): void {
    TestBed.configureTestingModule({ imports: [GroupCompletionComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(GroupCompletionFacade);
    facade.show(kind);
    fixture = TestBed.createComponent(GroupCompletionComponent);
    fixture.detectChanges();
    // Una carga de catálogo de vehículos puede pedirse al abrir la pestaña «Vehículos»: no es lo que se prueba.
    http.match((r) => r.url.includes('/reference/vehicles') || r.url.endsWith('/vehicles/catalog')).forEach((r) => r.flush({ data: { items: [] } }));
  }

  /** Atiende la primera página de municipios. */
  function municipalities(n = 3, meta = {}): void {
    groups().flush(groupsBody(codes(n).map((c) => municipalityGroupDto(c)), meta));
    fixture.detectChanges();
  }

  afterEach(() => {
    http.match((r) => r.url.includes('/groups') || r.url.includes('/operations/trips')).forEach((r) => !r.cancelled && r.flush({ data: [], meta: {} }));
    http.match(() => true);
    document.querySelectorAll('.fit-frame').forEach((n) => n.remove());
  });

  describe('municipios', () => {
    beforeEach(() => init());

    it('muestra esqueletos mientras carga y la tabla al llegar la página', () => {
      expect(qa('[data-testid="group-skeleton"]').length).toBe(8);
      municipalities();
      expect(qa('[data-testid="group-skeleton"]').length).toBe(0);
      expect(qa('[data-testid="group-row"]').length).toBe(3);
    });

    it('dice que los km los declara la empresa, rotula el valor «Promedio declarado por la empresa» y no precarga ningún campo', () => {
      municipalities();

      expect(text('[data-testid="group-helper"]')).toBe('Los kilómetros los declara su empresa. LoGyCO₂ no propone ni calcula una distancia para viajes dentro de un mismo municipio.');
      expect(text('thead')).toContain('Km por viaje (promedio declarado)');
      expect(input('00001').getAttribute('aria-label')).toContain('Promedio declarado por la empresa');
      expect(qa<HTMLInputElement>('input[data-gc-input]').every((i) => i.value === '' && !i.getAttribute('value'))).toBeTrue();
      expect(qa<HTMLInputElement>('input[data-gc-input]').every((i) => !i.placeholder)).toBeTrue();
      expect(text('[data-testid="group-filled"]')).toBe('0');
      expect(text('[data-testid="group-affected"]')).toBe('—');
      expect(q<HTMLButtonElement>('[data-testid="group-preview"]')!.disabled).toBeTrue();
    });

    it('no muestra claves internas (municipality:…) ni códigos de acción', () => {
      municipalities();

      expect(el().textContent).not.toContain('municipality:');
      expect(el().textContent).not.toContain('DECLARE_DISTANCE');
      expect(text('[data-testid="group-row"]')).toContain('Municipio 00001, Departamento');
    });

    it('pestañas con el conteo de grupos del servidor y paginador «Página 1 de 3»', () => {
      municipalities();

      expect(text('[data-testid="group-tab-municipality"]')).toContain('Distancias por municipio');
      expect(text('[data-testid="group-count-municipality"]')).toBe('20');
      expect(text('[data-testid="group-count-vehicle"]')).toBe('9');
      expect(text('[data-testid="group-pager"]')).toContain('Página 1 de 3');
      expect(q<HTMLButtonElement>('[data-testid="group-prev"]')!.disabled).toBeTrue();
    });

    it('escribir con coma habilita la vista previa; un valor inválido se marca en la fila con aria-invalid', () => {
      municipalities();
      type(input('00001'), '12,5');

      expect(text('[data-testid="group-filled"]')).toBe('1');
      expect(q<HTMLButtonElement>('[data-testid="group-preview"]')!.disabled).toBeFalse();

      type(input('00002'), '900');
      expect(input('00002').getAttribute('aria-invalid')).toBe('true');
      expect(text('#gc-st-00002')).toBe('No puede superar 500 km.');
      expect(input('00002').getAttribute('aria-describedby')).toBe('gc-st-00002');
      expect(q<HTMLButtonElement>('[data-testid="group-preview"]')!.disabled).toBeTrue();
    });

    it('Enter baja al siguiente campo de la columna y, en el último, al botón de vista previa', () => {
      municipalities();
      type(input('00001'), '10');
      input('00001').focus();
      input('00001').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(document.activeElement).toBe(input('00002'));

      input('00003').focus();
      input('00003').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(document.activeElement).toBe(q('[data-testid="group-preview"]'));
    });

    it('lo escrito en la página 1 sigue ahí al volver de la página 2', () => {
      municipalities();
      type(input('00001'), '12');
      q<HTMLButtonElement>('[data-testid="group-next"]')!.click();
      groups().flush(groupsBody([municipalityGroupDto('00009')], { page: 2 }));
      fixture.detectChanges();
      expect(text('[data-testid="group-pager"]')).toContain('Página 2 de 3');
      expect(text('[data-testid="group-filled"]')).toBe('1');

      q<HTMLButtonElement>('[data-testid="group-prev"]')!.click();
      groups().flush(groupsBody(codes(3).map((c) => municipalityGroupDto(c))));
      fixture.detectChanges();
      expect(input('00001').value).toBe('12');
    });

    it('«Vista previa» muestra por fila «Se calculan N · quedan M pendientes», los totales y el botón «Aplicar a N viajes»', () => {
      municipalities();
      type(input('00001'), '12,5');
      q<HTMLButtonElement>('[data-testid="group-preview"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ data: municipalityPreviewDto() });
      fixture.detectChanges();

      expect(text('#gc-st-00001')).toBe('Se calculan 90 · quedan 10 pendientes');
      expect(text('[data-testid="group-affected"]')).toBe('100');
      expect(text('[data-testid="group-kg"]')).toBe('81.250');
      expect(text('[data-testid="group-apply"]')).toBe('Aplicar a 100 viajes');
      expect(q('[data-testid="group-preview"]')).toBeNull();
    });

    it('aplicar muestra el resumen en línea, anuncia por la región viva y vacía los campos', () => {
      municipalities();
      type(input('00001'), '12,5');
      q<HTMLButtonElement>('[data-testid="group-preview"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ data: municipalityPreviewDto() });
      fixture.detectChanges();
      q<HTMLButtonElement>('[data-testid="group-apply"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/apply`).flush({ data: municipalityApplyDto() });
      fixture.detectChanges();

      expect(text('[data-testid="group-message"]')).toBe('Aplicados 100 · ahora calculados 90 · siguen pendientes 10 · retenidos 0');
      expect(q('[data-testid="group-live"]')!.getAttribute('aria-live')).toBe('polite');
      expect(text('[data-testid="group-live"]')).toContain('Listo: 100 viajes completados');
      municipalities();
      expect(input('00001').value).toBe('');
    });

    it('un error 422 de una fila se pinta en esa fila', () => {
      municipalities();
      type(input('00002'), '20');
      q<HTMLButtonElement>('[data-testid="group-preview"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'municipalities.0.distance_km', message: 'Distancia no válida', type: 'value_error' }] } }, { status: 422, statusText: 'Unprocessable' });
      fixture.detectChanges();

      expect(text('#gc-st-00002')).toBe('Distancia no válida');
      expect(input('00002').getAttribute('aria-invalid')).toBe('true');
    });

    it('409 de revisión vencida lo dice en la franja y pide revisar de nuevo', () => {
      municipalities();
      type(input('00001'), '12');
      q<HTMLButtonElement>('[data-testid="group-preview"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ data: municipalityPreviewDto() });
      fixture.detectChanges();
      q<HTMLButtonElement>('[data-testid="group-apply"]')!.click();
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/apply`).flush({ error: { code: 'COMPLETION_PREVIEW_STALE', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(text('[data-testid="group-message"]')).toContain('Hay más viajes afectados que en la revisión');
      expect(q('[data-testid="group-preview"]')).not.toBeNull();
    });

    it('durante la petición los campos y botones quedan deshabilitados', () => {
      municipalities();
      type(input('00001'), '12');
      q<HTMLButtonElement>('[data-testid="group-preview"]')!.click();
      fixture.detectChanges();

      expect(input('00001').disabled).toBeTrue();
      expect(q<HTMLButtonElement>('[data-testid="group-clear"]')!.disabled).toBeTrue();
      expect(q('[data-testid="group-preview"]')!.getAttribute('aria-busy')).toBe('true');
      http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ data: municipalityPreviewDto() });
    });

    it('«Limpiar» vacía los campos de todas las páginas', () => {
      municipalities();
      type(input('00001'), '12');
      q<HTMLButtonElement>('[data-testid="group-clear"]')!.click();
      fixture.detectChanges();

      expect(input('00001').value).toBe('');
      expect(text('[data-testid="group-filled"]')).toBe('0');
    });

    it('sin grupos: estado vacío «No hay viajes por completar por municipio»', () => {
      groups().flush(groupsBody([], { total_pages: 0, totals: { municipality: { groups: 0, trips: 0 }, vehicle: { groups: 0, trips: 0 } }, ungrouped: {} }));
      fixture.detectChanges();

      expect(text('[data-testid="group-empty"]')).toContain('No hay viajes por completar por municipio');
    });

    it('un error de carga se dice con «Reintentar»', () => {
      groups().flush({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500, statusText: 'Error' });
      fixture.detectChanges();

      expect(q('[data-testid="group-error"]')).not.toBeNull();
      q<HTMLButtonElement>('[data-testid="group-retry"]')!.click();
      municipalities();
      expect(qa('[data-testid="group-row"]').length).toBe(3);
    });

    it('avisa cuántos viajes no se completan por grupo (ungrouped)', () => {
      municipalities();
      expect(text('[data-testid="group-message"]')).toBe('15 viajes pendientes más no se completan por grupo.');
    });

    it('con 20 municipios y 8 por página son 3 páginas (8, 8 y 4) y la tabla conserva su alto', () => {
      municipalities(8);
      const first = q('[data-testid="group-table-wrap"]')!.getBoundingClientRect().height;

      q<HTMLButtonElement>('[data-testid="group-next"]')!.click();
      groups().flush(groupsBody(codes(4).map((c) => municipalityGroupDto(`9${c}`)), { page: 3 }));
      fixture.detectChanges();

      expect(qa('[data-testid="group-row"]').length).toBe(4);
      expect(q('[data-testid="group-table-wrap"]')!.getBoundingClientRect().height).toBe(first);
    });
  });

  describe('vehículos', () => {
    const vehicles = (roles: string[] = ['ORG_ADMIN']): void => {
      init(roles, 'vehicle');
      groups().flush(groupsBody([vehicleGroupDto('ABC123', 'SET_VEHICLE_FUEL'), vehicleGroupDto('DEF456', 'SET_VEHICLE_CONFIGURATION'), vehicleGroupDto('GHI789', 'DECLARE_VEHICLE_EFFICIENCY'), vehicleGroupDto('NOV000', 'SET_VEHICLE_FUEL', { form: { ...vehicleGroupDto('NOV000', 'x').form, vehicle_id: null, missing: ['vehicle'] } })], { kind: 'vehicle', total_pages: 1 }));
      fixture.detectChanges();
    };

    it('muestra el control adecuado a la acción sugerida y ningún código interno', () => {
      vehicles();

      expect(q('[data-testid="group-action-vehicle:ABC123"] [data-testid="group-fuel"]')).not.toBeNull();
      expect(q('[data-testid="group-action-vehicle:DEF456"] [data-testid="group-configuration"]')).not.toBeNull();
      expect(q('[data-testid="group-action-vehicle:GHI789"] [data-testid="group-efficiency"]')!.textContent).toContain('Declarar rendimiento');
      expect(q('[data-testid="group-action-vehicle:NOV000"] [data-testid="group-register-vehicle"]')).not.toBeNull();
      expect(el().textContent).not.toContain('SET_VEHICLE');
      expect(el().textContent).not.toContain('vehicle:');
    });

    it('«Guardar» solo se habilita con un combustible elegido (el selector empieza vacío)', () => {
      vehicles();
      const row = q('[data-testid="group-action-vehicle:ABC123"]')!;
      const select = row.querySelector<HTMLSelectElement>('[data-testid="group-fuel"]')!;
      const save = row.querySelector<HTMLButtonElement>('[data-testid="group-save"]')!;

      expect(select.value).toBe('');
      expect(save.disabled).toBeTrue();
      select.value = 'DIESEL';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(save.disabled).toBeFalse();
    });

    it('sin permiso para administrar vehículos los controles quedan deshabilitados y se dice por qué; el rendimiento sigue abriendo su propio diálogo', () => {
      vehicles(['ORG_ANALYST']);

      expect(q<HTMLSelectElement>('[data-testid="group-fuel"]')!.disabled).toBeTrue();
      expect(q<HTMLButtonElement>('[data-testid="group-save"]')!.disabled).toBeTrue();
      expect(text('[data-testid="group-vehicle-hint"]')).toContain('Solo quien administra vehículos');
      expect(q<HTMLButtonElement>('[data-testid="group-efficiency"]')!.disabled).toBeFalse();
    });

    it('lo que el servidor dice que puede estimarse se ofrece con «Puede estimarse» (no se estima solo)', () => {
      vehicles();
      facade.vehicleOutcomes.set({ 'vehicle:ABC123': { message: 'Guardado. 40 viajes reevaluados; 5 siguen pendientes.', canEstimate: true } });
      fixture.detectChanges();

      expect(text('[data-testid="group-vehicle-outcome"]')).toContain('Guardado');
      expect(text('[data-testid="group-estimate"]')).toBe('Puede estimarse');
    });

    it('en esta pestaña no hay botón de vista previa', () => {
      vehicles();
      expect(q('[data-testid="group-preview"]')).toBeNull();
    });
  });

  describe('cabe en la ventana sin scroll (fit)', () => {
    /** Aloja el módulo donde queda en «Por completar» (≈ 270 px bajo el borde por el encabezado y los filtros) y lo deja asentar. */
    async function settle(innerHeight: number, rowsServed: number): Promise<{ height: number; bottom: number; top: number }> {
      const frame = document.createElement('div');

      frame.className = 'fit-frame';
      frame.style.cssText = 'position: absolute; left: 0; top: 270px; width: 988px;';
      document.body.appendChild(frame);
      Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
      init();
      frame.appendChild(el());
      await new Promise((resolve) => setTimeout(resolve, 200));
      // La primera petición (8 filas) se atiende y, si la medida cambió el tamaño, la segunda trae las filas que caben.
      const first = http.match((r) => r.url === `${COMPLETIONS_URL}/groups`);

      first.filter((r) => !r.cancelled).forEach((r) => r.flush(groupsBody(codes(Math.min(rowsServed, Number(r.request.params.get('page_size')))).map((c) => municipalityGroupDto(c)))));
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 250));
      const again = http.match((r) => r.url === `${COMPLETIONS_URL}/groups`);

      again.filter((r) => !r.cancelled).forEach((r) => r.flush(groupsBody(codes(Math.min(rowsServed, Number(r.request.params.get('page_size')))).map((c) => municipalityGroupDto(c)))));
      fixture.detectChanges();

      const rect = el().getBoundingClientRect();

      return { height: Math.round(rect.height), bottom: Math.round(rect.bottom), top: Math.round(rect.top) };
    }

    afterEach(() => Reflect.deleteProperty(window, 'innerHeight'));

    for (const [innerHeight, minRows] of [[800, 5], [629, 3]] as const) {
      it(`ventana de ${innerHeight} px de alto: el módulo termina dentro de la ventana, sin scroll interno (mínimo ${minRows} filas)`, async () => {
        const { height, bottom } = await settle(innerHeight, 8);
        const rows = qa('[data-testid="group-row"]').length;
        const scrollers = qa('*').filter((n) => ['auto', 'scroll'].includes(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1);

        // Medición visible en el reporte de la prueba.
        console.info(`[fit ${innerHeight}px] ${rows} filas; módulo ${height} px; llega a ${bottom} de ${innerHeight}`);
        expect(rows).toBeGreaterThanOrEqual(minRows);
        expect(rows).toBeLessThanOrEqual(8);
        expect(scrollers).withContext('regiones con scroll interno').toEqual([]);
        expect(bottom).toBeLessThanOrEqual(innerHeight);
      });
    }
  });
});
