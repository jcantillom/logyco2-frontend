import { ActivatedRoute, provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { buildSuperAdmin, buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { PLACES_URL } from '../../../testing/places';
import { SETTINGS_URL, settingsDto } from '../../../testing/vehicle-efficiency';
import { SessionStore } from '../../core/auth/session.store';
import { routes } from '../../app.routes';
import { SettingsComponent } from './settings.component';

const PLACES_CHOICES_URL = `${PLACES_URL}/choices`;

describe('Configuración', () => {
  function render(platform: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { data: { platform } } } }],
    });
    signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('en la consola de plataforma solo muestra la cuenta (sin empresa)', () => {
    const el = render(true);
    expect(el.querySelector('#prof')?.textContent).toContain('Mi cuenta');
    expect(el.querySelector('[role=tablist]')!.textContent).not.toContain('Importación');
    expect(el.querySelector('#company')).toBeNull();
    expect(el.textContent).not.toContain('No perteneces a ninguna empresa');
  });

  it('en el espacio de empresa muestra «Mi empresa» en singular y sin lista ni botón para cambiar de empresa', () => {
    const el = render(false);

    expect(el.querySelector('#company')!.textContent).toContain('Mi empresa');
    expect(el.querySelector('#orgs')).toBeNull();
    expect(el.textContent).not.toContain('Mis empresas');
    expect(el.textContent).not.toContain('Usar esta empresa');
    expect(el.querySelector('[data-testid="no-company"]')).not.toBeNull(); // el superadministrador de la prueba no tiene membresía
  });

  it('con membresía muestra el nombre de la empresa, el rol y el enlace a «Datos de mi empresa»', () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { platform: false } } } }],
    });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="my-company"]')!.textContent).toContain(ORG_ENVIA.name);
    expect(el.querySelector('[data-testid="my-roles"]')!.textContent).toContain('Administrador');
    expect(el.querySelector('[data-testid="to-company"]')!.getAttribute('href')).toBe('/mi-empresa');
  });

  describe('Importación de cargas (ajustes de la empresa)', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<SettingsComponent>>;
    let http: HttpTestingController;
    const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
    const radios = (name: string): HTMLInputElement[] => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(`input[name="${name}"]`));

    /** Monta la pantalla y abre la pestaña pedida (los ajustes de importación solo se piden al abrir «Importación»). */
    function renderAs(roles: string[], settings: object = settingsDto(), tab: 'import' | 'places' | 'look' = 'import'): void {
      TestBed.configureTestingModule({ imports: [SettingsComponent], providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { data: { platform: false } } } }] });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      q<HTMLButtonElement>(`[data-testid="tab-${tab}"]`)?.click();
      fixture.detectChanges();

      if (tab === 'import') {
        http.expectOne(SETTINGS_URL).flush({ data: settings });
        fixture.detectChanges();
      }
    }

    afterEach(() => http?.match(() => true));

    it('ORG_ADMIN ve las opciones del servidor con la vigente marcada y puede cambiarlas', () => {
      renderAs(['ORG_ADMIN']);

      expect(radios('est-mode').map((r) => r.value)).toEqual(['OFF', 'ASK', 'AUTO']);
      expect(radios('est-mode').find((r) => r.checked)!.value).toBe('ASK');
      expect(radios('cargo-mode').map((r) => r.value)).toEqual(['ASK', 'AUTO_KG']);
      expect(radios('est-mode').every((r) => !r.disabled)).toBeTrue();

      radios('est-mode')[2].click();
      fixture.detectChanges();
      const put = http.expectOne(SETTINGS_URL);

      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ mode: 'AUTO' });
      put.flush({ data: settingsDto({ mode: 'AUTO' }) });
      fixture.detectChanges();

      expect(radios('est-mode').find((r) => r.checked)!.value).toBe('AUTO');
      expect(q('[data-testid="settings-saved"]')!.textContent).toContain('Rendimiento al importar: estimar automáticamente.');
    });

    it('cambiar solo la unidad de la carga envía solo cargo_unit_mode', () => {
      renderAs(['ORG_ADMIN']);
      radios('cargo-mode')[1].click();
      fixture.detectChanges();

      expect(http.expectOne(SETTINGS_URL).request.body).toEqual({ cargo_unit_mode: 'AUTO_KG' });
    });

    it('un lector ve los ajustes en solo lectura, con la nota, y no puede enviar cambios', () => {
      renderAs(['ORG_VIEWER']);

      expect(radios('est-mode').every((r) => r.matches(':disabled'))).toBeTrue();
      expect(radios('cargo-mode').every((r) => r.matches(':disabled'))).toBeTrue();
      expect(q('[data-testid="settings-readonly"]')!.textContent).toContain('Solo un administrador');
    });

    it('«Lugares de tu empresa» sale con imports:create y lee las decisiones; el visor no la ve ni pide nada', () => {
      renderAs(['ORG_ANALYST'], settingsDto(), 'places');

      expect(q('[data-testid="place-choices-card"] h2')!.textContent).toContain('Lugares de tu empresa');
      http.expectOne({ method: 'GET', url: PLACES_CHOICES_URL }).flush({ data: [] });
      fixture.detectChanges();

      expect(q('[data-testid="place-choices-empty"]')).not.toBeNull();
    });

    it('un lector no ve «Lugares de tu empresa» ni llama al servidor', () => {
      renderAs(['ORG_VIEWER'], settingsDto(), 'places');

      expect(q('[data-testid="tab-places"]')).toBeNull();
      expect(q('[data-testid="place-choices-card"]')).toBeNull();
      http.expectNone(PLACES_CHOICES_URL);
    });

    it('con la bandera global apagada lo dice', () => {
      renderAs(['ORG_ADMIN'], settingsDto({ platform_enabled: false }));

      expect(q('[data-testid="settings-platform-off"]')).not.toBeNull();
    });

    it('un error al guardar se anuncia con role=alert', () => {
      renderAs(['ORG_ADMIN']);
      radios('est-mode')[0].click();
      http.expectOne(SETTINGS_URL).flush({ error: { code: 'ORGANIZATION_ACCESS_DENIED', message: 'x' } }, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(q('[data-testid="settings-error"]')!.getAttribute('role')).toBe('alert');
      expect(radios('est-mode').find((r) => r.checked)!.value).toBe('ASK');
    });

    it('el CSS de los ajustes usa solo tokens, sin scroll interno', () => {
      renderAs(['ORG_ADMIN']);
      const css = Array.from(document.querySelectorAll('style')).map((s) => (s.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '')).filter((c) => c.includes('.opt:has')).join('\n');

      expect(css).toContain('.opt');
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
      expect(css).not.toMatch(/rgb\(/);
      expect(css).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
    });
  });

  describe('pestañas, cuenta y accesibilidad', () => {
    let fixture: ReturnType<typeof TestBed.createComponent<SettingsComponent>>;
    let http: HttpTestingController;
    let frame: HTMLElement | undefined;
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
    const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 40));

    function mountAs(roles: string[], framed = false): void {
      TestBed.configureTestingModule({ imports: [SettingsComponent], providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { data: { platform: false } } } }] });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(SettingsComponent);

      if (framed) {
        frame = document.createElement('main');
        frame.style.cssText = 'position: fixed; left: 0; top: 0; width: 1100px; height: 706px; box-sizing: border-box; padding: 14px 28px 16px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto;';
        document.body.appendChild(frame);
        frame.appendChild(el());
      }

      fixture.detectChanges();
    }

    const open = (tab: string): void => {
      q<HTMLButtonElement>(`[data-testid="tab-${tab}"]`)!.click();
      fixture.detectChanges();
    };

    afterEach(() => {
      http?.match(() => true);
      frame?.remove();
      frame = undefined;
    });

    it('un administrador ve las cuatro pestañas en su orden y cada panel tiene su contenido', () => {
      mountAs(['ORG_ADMIN']);

      expect(Array.from(el().querySelectorAll('[role=tab]')).map((t) => t.textContent!.trim())).toEqual(['Cuenta', 'Apariencia', 'Importación', 'Lugares de tu empresa']);
      expect(q('#panel-account #prof')).not.toBeNull();
      expect(q('#panel-account #company')).not.toBeNull();
      open('look');
      expect(q('#panel-look #look')).not.toBeNull();
      expect(q('#panel-account')).toBeNull();
      open('import');
      http.expectOne(SETTINGS_URL).flush({ data: settingsDto() });
      expect(q('#panel-import [data-testid="import-settings"]')).not.toBeNull();
      open('places');
      http.expectOne({ method: 'GET', url: PLACES_CHOICES_URL }).flush({ data: [] });
      expect(q('#panel-places [data-testid="place-choices-card"]')).not.toBeNull();
    });

    it('la pestaña activa se anuncia con aria-selected y se recorre con las flechas, Inicio y Fin', () => {
      mountAs(['ORG_ADMIN']);
      const tab = (id: string): HTMLElement => q(`[data-testid="tab-${id}"]`)!;
      const key = (name: string): void => {
        tab(['account', 'look', 'import', 'places'].find((id) => tab(id).getAttribute('aria-selected') === 'true')!).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
        fixture.detectChanges();
      };

      expect(tab('account').getAttribute('aria-selected')).toBe('true');
      expect(tab('look').getAttribute('tabindex')).toBe('-1');
      key('ArrowRight');
      expect(tab('look').getAttribute('aria-selected')).toBe('true');
      key('End');
      expect(tab('places').getAttribute('aria-selected')).toBe('true');
      http.match(() => true);
      key('ArrowRight');
      expect(tab('account').getAttribute('aria-selected')).toBe('true');
      key('ArrowLeft');
      expect(tab('places').getAttribute('aria-selected')).toBe('true');
      key('Home');
      expect(tab('account').getAttribute('aria-selected')).toBe('true');
    });

    it('para un usuario que no es de plataforma no muestra «Roles globales: Ninguno» ni la línea con el vencimiento de la sesión', () => {
      mountAs(['ORG_ADMIN']);

      expect(el().textContent).not.toContain('Roles globales');
      expect(el().textContent).not.toContain('Ninguno');
      expect(q('[data-testid="session-expiry"]')).toBeNull();
      expect(el().textContent).not.toMatch(/Vence:/);
    });

    it('quien administra la plataforma sí ve sus roles globales y el vencimiento de la sesión', () => {
      TestBed.configureTestingModule({ imports: [SettingsComponent], providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { data: { platform: true } } } }] });
      signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
      fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();

      expect(q('[data-testid="global-roles"]')).not.toBeNull();
      expect(q('[data-testid="session-expiry"]')).not.toBeNull();
      expect(Array.from(el().querySelectorAll('[role=tab]')).map((t) => t.textContent!.trim())).toEqual(['Cuenta', 'Apariencia']);
    });

    it('las opciones de tema y paleta son grupos de radio con su nombre y el valor marcado en el radio nativo', () => {
      mountAs(['ORG_ADMIN']);
      open('look');
      const groups = Array.from(el().querySelectorAll<HTMLElement>('fieldset[role="radiogroup"]'));

      expect(groups.length).toBe(2);
      groups.forEach((g) => {
        const label = document.getElementById(g.getAttribute('aria-labelledby')!);

        expect(label?.textContent!.trim().length).toBeGreaterThan(0);
        expect(g.querySelectorAll('input[type="radio"]').length).toBeGreaterThan(1);
        expect(g.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked').length).toBe(1);
      });
    });

    it('las opciones de importación también son grupos de radio con nombre', () => {
      mountAs(['ORG_ADMIN']);
      open('import');
      http.expectOne(SETTINGS_URL).flush({ data: settingsDto() });
      fixture.detectChanges();
      const groups = Array.from(el().querySelectorAll<HTMLElement>('app-efficiency-settings fieldset'));

      expect(groups.length).toBe(2);
      groups.forEach((g) => {
        expect(g.getAttribute('role')).toBe('radiogroup');
        expect(g.getAttribute('aria-labelledby')).toBeTruthy();
      });
    });

    it('la ruta pide fit', () => {
      const route = routes.flatMap((r) => r.children ?? []).find((r) => r.path === 'configuracion' && r.data?.['breadcrumb'] === 'Configuración')!;

      expect(route.data!['fit']).toBeTrue();
    });

    for (const tab of ['account', 'look', 'import', 'places']) {
      it(`la pestaña «${tab}» cabe en 800 px de alto sin scroll`, async () => {
        mountAs(['ORG_ADMIN'], true);
        open(tab);

        if (tab === 'import') http.expectOne(SETTINGS_URL).flush({ data: settingsDto() });

        if (tab === 'places') {
          http.expectOne({ method: 'GET', url: PLACES_CHOICES_URL }).flush({
            data: Array.from({ length: 8 }, (_, i) => ({ id: `ch-${i}`, place_text: `SAN PEDRO ${i}, ANTIOQUIA`, municipality_code: '05664', municipality_name: 'San Pedro de los Milagros', department: 'Antioquia', note: i === 0 ? 'Confirmado con el cliente' : null, chosen_by: 'usr-9', chosen_at: '2026-11-20T15:00:00Z' })),
          });
        }

        fixture.detectChanges();
        await pause();
        fixture.detectChanges();
        await pause();

        const bottom = Math.round(Math.max(...Array.from(frame!.querySelectorAll('.card, .tabs')).map((n) => n.getBoundingClientRect().bottom)) - frame!.getBoundingClientRect().top);

        console.info(`[fit 800px] configuración/${tab}: scrollHeight ${frame!.scrollHeight} <= ${frame!.clientHeight}; el último bloque llega a ${bottom}`);
        expect(frame!.scrollHeight).toBeLessThanOrEqual(frame!.clientHeight);
        expect(bottom).toBeLessThanOrEqual(frame!.clientHeight - 16);
      });
    }
  });
});
