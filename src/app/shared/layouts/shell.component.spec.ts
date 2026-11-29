import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildSuperAdmin, buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { BiAvailabilityStore } from '../../core/org/bi-availability.store';
import { OrganizationContext } from '../../core/org/organization-context';
import { CurrentUser } from '../../domain/models/identity';
import { Router } from '@angular/router';
import { NAV_AUTO_FIT } from './nav-auto-fit';
import { ShellComponent } from './shell.component';
import { switchCompany } from '../../../testing/switch-company';

@Component({ template: '' })
class BlankPage {}

/** Título de una categoría: el botón de plegado, o el nombre accesible de la lista cuando solo tiene una opción. */
const titleOf = (group: Element | null): string | null | undefined => group!.querySelector('.group-toggle')?.textContent?.trim() ?? group!.querySelector('ul')?.getAttribute('aria-label');
const titles = (el: HTMLElement): (string | null | undefined)[] => Array.from(el.querySelectorAll('nav .group')).map(titleOf);

describe('ShellComponent: navegación y visibilidad condicionada', () => {
  let fixture: ComponentFixture<ShellComponent>;

  function render(user: CurrentUser): HTMLElement {
    signInAs(user, TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const labels = (el: HTMLElement): string[] =>
    Array.from(el.querySelectorAll('nav a.nav-link .label')).map((n) => n.textContent?.trim() ?? '');

  /** Sin preferencia guardada el menú parte plegado; las pruebas de visibilidad parten de «todo desplegado» salvo las de plegado. */
  let defaultPreference: string | null = '[]';
  /** La ventana de pruebas es diminuta: el plegado automático por alto solo se activa en su propia prueba. */
  let autoFit = false;

  beforeEach(() => {
    defaultPreference = '[]';
    autoFit = false;
    const realGet = Storage.prototype.getItem;
    spyOn(Storage.prototype, 'getItem').and.callFake(function (this: Storage, key: string) {
      return realGet.call(this, key) ?? (key.startsWith('logyco2.nav-folded.') ? defaultPreference : null);
    });
    TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
  });

  it('ORG_ADMIN ve el menú agrupado del diseño: Inicio, Datos operativos, Huella de carbono, LoGyCO₂ Intelligence y Administración', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));
    expect(titles(el)).toEqual([
      'Inicio', 'Datos operativos', 'Huella de carbono', 'LoGyCO₂ Intelligence', 'Administración',
    ]);
    expect(labels(el)).toEqual([
      'Resumen', 'Mis vehículos', 'Cargar información', 'Viajes', 'Mis emisiones',
      'Análisis de emisiones', 'Cálculo de emisiones', 'Plan de reducción', 'Reportes', 'Vista general', 'Referencias de combustibles', 'Indicadores de costos', 'Usuarios y accesos', 'Datos de mi empresa', 'Configuración',
    ]);
    expect(el.querySelector('.side-foot .help')!.textContent).toContain('Ayuda y soporte');
  });

  it('no incluye inteligencia de mercado, conciliación, evidencias ni consolas de plataforma', () => {
    const visible = labels(render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] })));
    ['Mercado y costos', 'Conciliación', 'Evidencias', 'Empresas', 'Superadministradores'].forEach((x) => expect(visible).not.toContain(x));
  });

  it('muestra la empresa activa y el rol bajo el logo', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));
    expect(el.querySelector('.company')!.textContent).toContain('ENVIA');
    expect(el.querySelector('.company')!.textContent).toContain('Administrador de empresa');
    expect(el.querySelector('.company .chev')).toBeNull(); // una sola empresa: no hay nada que elegir
  });

  it('«Datos de mi empresa» lleva a la vista de la empresa activa', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));
    const link = Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Datos de mi empresa'))!;
    expect(link.getAttribute('href')).toBe('/mi-empresa');
  });

  it('el bloque de empresa es solo informativo: nombre y rol, sin lista ni selector (un usuario pertenece a una sola empresa)', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));

    expect(el.querySelector('.company')!.textContent).toContain('ENVIA');
    expect(el.querySelector('.company-btn')!.hasAttribute('aria-haspopup')).toBeFalse();
    el.querySelector<HTMLButtonElement>('.company-btn')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.company-list')).toBeNull();
  });

  it('«Huella de carbono → Cálculo de emisiones» (entre Análisis y Plan de reducción) es una pantalla real que solo ve ORG_ADMIN; no existen las categorías Descarbonización ni Resultados', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));
    const link = Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Cálculo de emisiones'))!;

    expect(link.getAttribute('href')).toBe('/calculo-emisiones');
    expect(link.classList.contains('soon-item')).toBeFalse();
    expect(titleOf(link.closest('.group'))).toBe('Huella de carbono');
    expect(Array.from(link.closest('.group')!.querySelectorAll('a.nav-link .label')).map((n) => n.textContent!.trim())).toEqual(['Mis emisiones', 'Análisis de emisiones', 'Cálculo de emisiones', 'Plan de reducción', 'Reportes']);
    expect(titles(el)).not.toContain('Descarbonización');
    expect(titles(el)).not.toContain('Resultados');

    for (const role of ['ORG_ANALYST', 'ORG_VIEWER', 'GUILD_VIEWER']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const other = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));

      expect(labels(other)).withContext(role).not.toContain('Cálculo de emisiones');
    }
  });

  it('estructura por rol: ORG_ANALYST y ORG_VIEWER ven Huella de carbono con 4 opciones (incluye Reportes; «Analítica BI» solo con tableros asignados); GUILD_VIEWER solo Inicio, Intelligence y Administración (con Configuración)', () => {
    for (const role of ['ORG_ANALYST', 'ORG_VIEWER']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
      const carbon = Array.from(el.querySelectorAll('nav .group')).find((g) => titleOf(g) === 'Huella de carbono')!;

      expect(Array.from(carbon.querySelectorAll('a.nav-link .label')).map((n) => n.textContent!.trim())).withContext(role).toEqual(['Mis emisiones', 'Análisis de emisiones', 'Plan de reducción', 'Reportes']);
    }
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
    expect(titles(render(buildUser({ memberships: [membership(ORG_ENVIA, ['GUILD_VIEWER'])] })))).toEqual(['Inicio', 'LoGyCO₂ Intelligence', 'Administración']);
  });

  it('«Mis vehículos» está en Datos operativos, es una pantalla real y lo ven ORG_ADMIN, ORG_ANALYST y ORG_VIEWER pero no el SUPER_ADMIN', () => {
    for (const role of ['ORG_ADMIN', 'ORG_ANALYST', 'ORG_VIEWER']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
      const link = Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Mis vehículos'))!;

      expect(link).withContext(role).toBeTruthy();
      expect(link.getAttribute('href')).toBe('/vehiculos');
      expect(link.classList.contains('soon-item')).toBeFalse();
      expect(titleOf(link.closest('.group'))).toBe('Datos operativos');
    }

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
    expect(labels(render(buildSuperAdmin()))).not.toContain('Mis vehículos');
  });

  describe('«Analítica BI»: solo con permiso Y con al menos un tablero asignado a la empresa', () => {
    const url = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/bi/dashboards`;
    const dashboards = (list: unknown[]) => ({ data: { dashboards: list, last_data_change: null }, meta: {} });
    const one = { id: 'd1', name: 'Tablero', description: null, embed_url: 'https://app.powerbi.com/view?r=FAKE-1' };

    for (const role of ['ORG_ADMIN', 'ORG_ANALYST', 'ORG_VIEWER']) {
      it(`${role}: con un tablero activo asignado la entrada aparece en «Huella de carbono»; sin tableros no hay módulo muerto`, () => {
        const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
        const http = TestBed.inject(HttpTestingController);

        http.expectOne(url).flush(dashboards([]));
        fixture.detectChanges();
        expect(labels(el)).not.toContain('Analítica BI');
        TestBed.inject(BiAvailabilityStore).load();
        http.expectOne(url).flush(dashboards([one]));
        fixture.detectChanges();
        expect(labels(el)).toContain('Analítica BI');
        expect(titleOf(Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.getAttribute('href') === '/analitica')!.closest('.group'))).toBe('Huella de carbono');
      });
    }

    it('sin bi:read (GUILD_VIEWER) no se hace ni la petición y la entrada no está', () => {
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['GUILD_VIEWER'])] }));

      TestBed.inject(HttpTestingController).expectNone(url);
      expect(labels(el)).not.toContain('Analítica BI');
    });

    it('el SUPER_ADMIN no ve la entrada de empresa (la administra desde la consola de la plataforma)', () => {
      expect(labels(render(buildSuperAdmin()))).not.toContain('Analítica BI');
    });
  });

  it('ORG_VIEWER no ve usuarios ni carga de información', () => {
    const visible = labels(render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_VIEWER'])] })));
    expect(visible).toContain('Reportes');
    expect(visible).not.toContain('Usuarios y accesos');
    expect(visible).not.toContain('Cargar información');
  });

  it('GUILD_VIEWER (rol heredado) conserva el Resumen, las 3 opciones de LoGyCO₂ Intelligence y Configuración', () => {
    expect(labels(render(buildUser({ memberships: [membership(ORG_ENVIA, ['GUILD_VIEWER'])] })))).toEqual(['Resumen', 'Vista general', 'Referencias de combustibles', 'Indicadores de costos', 'Configuración']);
  });

  it('«LoGyCO₂ Intelligence» es una categoría con Vista general, Referencias de combustibles e Indicadores de costos para los 4 roles de empresa con sector_reports:read', () => {
    const hrefs = ['/intelligence', '/intelligence/energia', '/intelligence/costos'];

    for (const role of ['ORG_ADMIN', 'ORG_ANALYST', 'ORG_VIEWER', 'GUILD_VIEWER']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
      const links = Array.from(el.querySelectorAll('nav a.nav-link')).filter((a) => hrefs.includes(a.getAttribute('href')!));

      expect(links.map((a) => a.getAttribute('href'))).withContext(role).toEqual(hrefs);
      links.forEach((a) => expect(a.classList.contains('soon-item')).toBeFalse());
      expect(new Set(links.map((a) => a.closest('.group')))).withContext(role).toEqual(new Set([links[0].closest('.group')]));
      expect(titleOf(links[0].closest('.group'))).toBe('LoGyCO₂ Intelligence');
    }
  });

  it('no ofrece «Administración de fuentes» (solo SUPER_ADMIN, en la consola)', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }));
    expect(Array.from(el.querySelectorAll('nav a.nav-link')).some((a) => a.getAttribute('href')!.includes('fuentes'))).toBeFalse();
  });

  it('sin la membresía de empresa (usuario sin roles de empresa) no aparece el ítem', () => {
    expect(labels(render(buildUser({ memberships: [membership(ORG_ENVIA, ['OTRO_ROL'])] })))).not.toContain('Vista general');
  });

  describe('categorías plegables', () => {
    const toggles = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('nav .group-toggle'));
    const admin = () => buildUser({ id: 'u-fold', memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] });
    const KEY = 'logyco2.nav-folded.u-fold';
    const go = async (url: string): Promise<void> => {
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };

    beforeEach(() => {
      defaultPreference = null;
      localStorage.clear();
      TestBed.inject(Router).resetConfig([{ path: '**', component: BlankPage }]);
    });
    afterEach(() => localStorage.clear());

    it('las categorías con más de una opción son botones con aria-expanded/aria-controls; las de una sola opción no llevan encabezado ni botón (solo el nombre accesible de la lista); no hay h2 en el menú', () => {
      const el = render(admin());

      expect(toggles(el).map((b) => b.textContent!.trim())).toEqual(['Datos operativos', 'Huella de carbono', 'LoGyCO₂ Intelligence', 'Administración']);
      expect(Array.from(el.querySelectorAll('nav .group.single')).map(titleOf)).toEqual(['Inicio']);
      expect(el.querySelectorAll('nav h2').length).toBe(0);
      el.querySelectorAll('nav .group.single').forEach((g) => {
        expect(g.querySelector('.group-toggle')).toBeNull();
        expect(g.querySelector('ul')!.hasAttribute('aria-labelledby')).toBeFalse();
      });
      toggles(el).filter((b) => b.getAttribute('aria-expanded') === 'true').forEach((b) => expect(el.querySelector('#nav-group-data')!.getAttribute('aria-labelledby')).toBe(b.id));
      toggles(el).forEach((b) => expect(b.getAttribute('aria-controls')).toBe('nav-group-' + ({ 'Datos operativos': 'data', 'Huella de carbono': 'carbon', 'LoGyCO₂ Intelligence': 'intelligence', 'Administración': 'admin' } as Record<string, string>)[b.textContent!.trim()]));
    });

    it('sin preferencia guardada parte abierta la categoría de la ruta activa y, salvo que sea otra categoría plegable, «Datos operativos»; el resto plegado', async () => {
      const el = render(admin());
      await go('/resumen');

      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);
      expect(labels(el)).toEqual(['Resumen', 'Mis vehículos', 'Cargar información', 'Viajes']);
      expect(localStorage.getItem(KEY)).toBeNull();

      await go('/operaciones');

      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);

      await go('/intelligence/energia'); // otra categoría plegable activa: Datos operativos no parte abierta

      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'true', 'false']);
      expect(labels(el)).toContain('Referencias de combustibles');
      expect(labels(el)).not.toContain('Mis vehículos');
      expect(Array.from(el.querySelectorAll('nav a.nav-link.active')).map((a) => a.textContent!.trim())).toEqual(['Referencias de combustibles']);

      await go('/calculo-emisiones'); // Huella de carbono contiene la ruta: Datos operativos no parte abierta
      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false', 'false']);
      expect(labels(el)).toContain('Reportes');

      await go('/reportes');
      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false', 'false']);

      await go('/usuarios');
      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'true']);

      await go('/resumen'); // al salir, vuelve el valor por defecto (sin estados que queden atascados)
      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);
    });

    it('jerarquía tipográfica: categorías y entradas de primer nivel (opción única, ayuda) más grandes y fuertes que las opciones, que cuelgan sangradas', () => {
      localStorage.setItem(KEY, '[]');
      const el = render(admin());
      document.body.appendChild(el);
      try {
        const style = (e: Element, pseudo?: string) => getComputedStyle(e, pseudo);
        const category = style(toggles(el)[0]);
        const item = style(el.querySelector('#nav-group-data a.nav-link')!);
        const top = el.querySelector('nav .group.single a.nav-link')!;

        expect(top.classList.contains('top')).toBeTrue();
        expect(parseFloat(category.fontSize)).toBeGreaterThan(parseFloat(item.fontSize));
        expect(Number(category.fontWeight)).toBeGreaterThan(Number(item.fontWeight));
        expect(style(top).fontSize).toBe(category.fontSize);
        expect(style(top).fontWeight).toBe(category.fontWeight);
        const list = el.querySelector('#nav-group-data')!;
        expect(parseFloat(style(list).paddingLeft)).toBe(21);
        expect(style(list, '::before').width).toBe('1px');
        expect(parseFloat(style(list, '::before').left)).toBe(16);
        expect(list.querySelector('a.nav-link')!.getBoundingClientRect().left - list.getBoundingClientRect().left).toBe(21);
        expect(style(el.querySelector('nav .group.single ul')!, '::before').content).toBe('none');
        expect(el.querySelector('#nav-group-data a.nav-link')!.classList.contains('top')).toBeFalse();
      } finally {
        el.remove();
      }
    });

    it('los botones de categoría miden al menos 32 px de alto y su alto no depende del texto (alvo táctil/WCAG 2.2)', () => {
      const el = render(admin());
      document.body.appendChild(el);
      try {
        toggles(el).forEach((b) => expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(32));
      } finally {
        el.remove();
      }
    });

    it('al plegar/desplegar los enlaces salen del DOM (no quedan enfocables), la elección explícita se guarda por usuario y se respeta al volver', async () => {
      const el = render(admin());
      await go('/vehiculos');
      expect(labels(el)).toContain('Mis vehículos');

      toggles(el)[0].click(); // pliega Datos operativos
      fixture.detectChanges();

      expect(labels(el)).not.toContain('Mis vehículos');
      expect((JSON.parse(localStorage.getItem(KEY)!) as string[]).sort()).toEqual(['admin', 'carbon', 'data', 'intelligence']);

      toggles(el)[1].click(); // despliega Huella de carbono
      fixture.detectChanges();
      expect(labels(el)).toContain('Mis emisiones');
      expect((JSON.parse(localStorage.getItem(KEY)!) as string[]).sort()).toEqual(['admin', 'data', 'intelligence']);

      fixture.destroy();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      TestBed.inject(Router).resetConfig([{ path: '**', component: BlankPage }]);
      const again = render(admin());
      expect(labels(again)).toContain('Mis emisiones');
      expect(labels(again)).not.toContain('Mis vehículos');
    });

    it('con preferencia explícita, un grupo plegado que contiene la ruta activa se despliega al entrar en él', async () => {
      localStorage.setItem(KEY, '["intelligence"]');
      const el = render(admin());
      expect(labels(el)).toContain('Mis vehículos');
      expect(labels(el)).not.toContain('Vista general');

      await go('/intelligence/energia');

      expect(labels(el)).toContain('Vista general');
      expect(Array.from(el.querySelectorAll('nav a.nav-link.active')).map((a) => a.textContent!.trim())).toEqual(['Referencias de combustibles']);
      expect(localStorage.getItem(KEY)).toBe('[]');
    });

    it('el valor guardado con el formato anterior (lista de ids plegados) cuenta como preferencia explícita', () => {
      localStorage.setItem(KEY, '["data"]');
      const el = render(admin());

      expect(labels(el)).not.toContain('Mis vehículos');
      expect(labels(el)).toContain('Mis emisiones');
      expect(labels(el)).toContain('Vista general');
    });

    it('un valor guardado con categorías que ya no existen (decarb, results) no rompe: se descartan y el resto se respeta', () => {
      localStorage.setItem(KEY, '["decarb","results","data"]');
      const el = render(admin());

      expect(labels(el)).not.toContain('Mis vehículos');
      expect(labels(el)).toContain('Mis emisiones');
      toggles(el)[0].click();
      fixture.detectChanges();
      expect(JSON.parse(localStorage.getItem(KEY)!) as string[]).toEqual([]);
    });

    it('un valor guardado ilegible se trata como sin preferencia', async () => {
      localStorage.setItem(KEY, '{no es json');
      const el = render(admin());
      await go('/resumen');

      expect(toggles(el).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);
    });

    it('si el menú no cabe en el alto de la ventana pliega solo las categorías de abajo (nunca la activa) y no hace scroll; al ganar alto vuelve a abrirlas', async () => {
      localStorage.setItem(KEY, '[]'); // preferencia explícita: todo abierto
      TestBed.resetTestingModule();
      autoFit = true;
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      TestBed.inject(Router).resetConfig([{ path: '**', component: BlankPage }]);
      const el = render(admin());
      await go('/usuarios'); // categoría activa: Administración (la última)
      const sidebar = el.querySelector<HTMLElement>('.sidebar')!;
      const nav = el.querySelector<HTMLElement>('nav')!;
      const settle = async (): Promise<void> => {
        for (let i = 0; i < 6; i++) {
          fixture.detectChanges();
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
      };

      sidebar.style.height = '720px';
      await settle();
      expect(nav.scrollHeight).toBeLessThanOrEqual(nav.clientHeight + 1);
      expect(labels(el)).toContain('Usuarios y accesos');
      expect(labels(el)).not.toContain('Mis emisiones');
      expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([]); // no es una preferencia: no se guarda

      sidebar.style.height = '1600px';
      await settle();
      expect(labels(el)).toContain('Mis emisiones');
      expect(labels(el)).toContain('Mis vehículos');
    });

    it('con el menú reducido a iconos se ven todas las opciones aunque haya categorías plegadas', () => {
      const el = render(admin());
      expect(labels(el)).not.toContain('Mis emisiones');

      el.querySelector<HTMLButtonElement>('.collapse-btn')!.click();
      fixture.detectChanges();

      expect(labels(el)).toContain('Mis emisiones');
      expect(el.querySelector('nav a.nav-link[href="/intelligence/costos"]')!.getAttribute('title')).toBe('Indicadores de costos');
    });

    it('funciona sin localStorage (falla al leer y al escribir)', () => {
      (Storage.prototype.getItem as jasmine.Spy).and.throwError('bloqueado');
      spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
      const el = render(admin());
      expect(labels(el)).not.toContain('Mis emisiones');

      toggles(el)[1].click();
      fixture.detectChanges();
      expect(labels(el)).toContain('Mis emisiones');
    });

    it('un grupo sin opciones visibles sigue oculto (GUILD_VIEWER ve Inicio, Intelligence y Administración con solo Configuración; sin Datos ni Huella)', () => {
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['GUILD_VIEWER'])] }));
      expect(Array.from(el.querySelectorAll('nav .group.single')).map(titleOf)).toEqual(['Inicio', 'Administración']);
      expect(toggles(el).map((b) => b.textContent!.trim())).toEqual(['LoGyCO₂ Intelligence']);
    });
  });

  it('el menú cambia al cambiar de empresa activa', () => {
    const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['GUILD_VIEWER'])] }));
    expect(labels(el)).toContain('Cargar información');

    switchCompany(ORG_COORDINADORA.id);
    fixture.detectChanges();

    expect(labels(el)).toEqual(['Resumen', 'Vista general', 'Referencias de combustibles', 'Indicadores de costos', 'Configuración']);
  });

  it('«Cargar información» es una pantalla real que ven ORG_ADMIN y ORG_ANALYST; ORG_VIEWER, GUILD_VIEWER y el Super Admin no la ven', () => {
    for (const role of ['ORG_ADMIN', 'ORG_ANALYST']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
      const link = Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Cargar información'))!;

      expect(link).withContext(role).toBeTruthy();
      expect(link.getAttribute('href')).toBe('/cargas');
      expect(link.classList.contains('soon-item')).toBeFalse();
      expect(link.querySelector('.pill')).toBeNull();
      expect(titleOf(link.closest('.group'))).toBe('Datos operativos');
    }

    for (const user of [buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_VIEWER'])] }), buildUser({ memberships: [membership(ORG_ENVIA, ['GUILD_VIEWER'])] }), buildSuperAdmin()]) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });

      expect(labels(render(user))).not.toContain('Cargar información');
    }
  });

  it('el menú ya no tiene «Calidad de datos»: ni para quien administra ni para nadie; los flujos viven en Cargas y en Mi empresa', () => {
    for (const user of [buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_VIEWER'])] }), buildSuperAdmin()]) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
      const el = render(user);

      expect(labels(el)).not.toContain('Calidad de datos');
      expect(Array.from(el.querySelectorAll('nav a')).map((a) => a.getAttribute('href'))).not.toContain('/calidad');
    }
  });

  it('atenúa y rotula «Próximamente» lo que no tiene backend', () => {
    const el = render(buildUser());
    const upload = (): Element => Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Análisis de emisiones'))!;
    expect(upload().classList.contains('soon-item')).toBeTrue();
    expect(upload().getAttribute('title')).toBe('Próximamente');
    expect(el.querySelector('nav a.nav-link')!.classList.contains('soon-item')).toBeFalse(); // Resumen
    expect(upload().getAttribute('aria-label')).toBe('Análisis de emisiones · Próximamente');
    expect(upload().querySelector('.pill')!.textContent).toBe('Próximamente'); // etiqueta visible en el menú
    expect(el.querySelector('nav a.nav-link .pill')).not.toBeNull();
    expect(el.querySelector('nav a.nav-link')!.querySelector('.pill')).toBeNull(); // Resumen no la lleva
    const mine = Array.from(el.querySelectorAll('nav a.nav-link')).find((a) => a.textContent!.includes('Mis emisiones'))!;
    expect(mine.classList.contains('soon-item')).toBeFalse(); // «Mis emisiones» ya tiene pantalla
    expect(mine.querySelector('.pill')).toBeNull();
  });

  it('avisa cuando el acceso a la empresa activa se perdió', () => {
    const el = render(buildUser());
    expect(el.querySelector('[data-testid="access-lost"]')).toBeNull();

    TestBed.inject(OrganizationContext).markAccessLost(ORG_ENVIA.id);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="access-lost"]')).not.toBeNull();
  });

  it('el sidebar es colapsable', () => {
    const el = render(buildUser());
    const button = el.querySelector<HTMLButtonElement>('.collapse-btn')!;
    expect(el.querySelector('.shell')?.classList.contains('collapsed')).toBeFalse();

    button.click();
    fixture.detectChanges();

    expect(el.querySelector('.shell')?.classList.contains('collapsed')).toBeTrue();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  describe('campana unificada (avisos y acciones pendientes)', () => {
    const bell = (el: HTMLElement): HTMLElement | null => el.querySelector('[data-testid="bell"]');
    const hasNoticesTab = (el: HTMLElement): boolean => {
      bell(el)!.click();
      fixture.detectChanges();

      return el.querySelector('[data-testid="tab-notices"]') !== null;
    };

    it('ORG_ADMIN y ORG_ANALYST la ven y consultan el conteo de la empresa activa', () => {
      for (const role of ['ORG_ADMIN', 'ORG_ANALYST']) {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
        const el = render(buildUser({ memberships: [membership(ORG_ENVIA, [role])] }));
        const http = TestBed.inject(HttpTestingController);

        expect(el.querySelectorAll('[data-testid="bell"]').length).withContext(role).toBe(1);
        http.expectOne(`http://api.test/api/v1/organizations/${ORG_ENVIA.id}/notifications/unread-count`).flush({ data: { count: 2 } });
        fixture.detectChanges();
        expect(el.querySelector('[data-testid="bell-count"]')!.textContent!.trim()).toBe('2');
        expect(bell(el)!.getAttribute('aria-label')).toBe('Notificaciones: 2 avisos sin leer');
        http.match(() => true);
      }
    });

    it('ORG_VIEWER y el Super Admin sin empresa siguen con una sola campana, sin pestaña de avisos ni peticiones de avisos', () => {
      for (const user of [buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_VIEWER'])] }), buildSuperAdmin(), buildUser({ memberships: [] })]) {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({ imports: [ShellComponent], providers: [...provideTestApp(), { provide: NAV_AUTO_FIT, useValue: autoFit }] });
        const el = render(user);
        const http = TestBed.inject(HttpTestingController);

        expect(el.querySelectorAll('[data-testid="bell"]').length).toBe(1);
        expect(hasNoticesTab(el)).toBeFalse();
        expect(el.querySelector('[data-testid="bell-panel"]')!.getAttribute('aria-label')).toBe('Acciones pendientes');
        http.expectNone((r) => r.url.includes('/notifications'));
        http.match(() => true);
      }
    });

    it('al cambiar de empresa vuelve a pedir el conteo de la nueva', () => {
      const el = render(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }));
      const http = TestBed.inject(HttpTestingController);

      http.expectOne(`http://api.test/api/v1/organizations/${ORG_ENVIA.id}/notifications/unread-count`).flush({ data: { count: 1 } });
      switchCompany(ORG_COORDINADORA.id);
      fixture.detectChanges();

      http.expectOne(`http://api.test/api/v1/organizations/${ORG_COORDINADORA.id}/notifications/unread-count`).flush({ data: { count: 6 } });
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="bell-count"]')!.textContent!.trim()).toBe('6');
      http.match(() => true);
    });
  });
});
