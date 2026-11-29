import { HttpRequest } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { routes } from '../../app.routes';
import { UsersComponent, userRowsFor } from './users.component';

const API = 'http://api.test/api/v1';
const SELF_ID = '99999999-9999-4999-8999-999999999999';
const page = (items: unknown[], total = items.length) => ({ data: items, meta: { pagination: { page: 1, page_size: 20, total, total_pages: 1, has_next: false, has_previous: false } } });
const person = (id: string, name: string, lastLogin: string | null) => ({
  id, full_name: name, email: `${id}@envia.co`, is_active: true, last_login_at: lastLogin,
  memberships: [{ membership_id: `m-${id}`, organization: ORG_ENVIA, status: 'ACTIVE', roles: ['ORG_ANALYST'] }],
});

describe('Usuarios y accesos: vista de la empresa', () => {
  let fixture: ComponentFixture<UsersComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UsersComponent], providers: [...provideTestApp(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();

    const totals: Record<string, number> = { ACTIVE: 5, PENDING: 2, SUSPENDED: 1 };
    http.match((r: HttpRequest<unknown>) => r.url === `${API}/users`).forEach((r) => {
      const status = r.request.params.get('membership_status');
      r.flush(status ? page([], totals[status]) : page([person(SELF_ID, 'Admin Propio', '2025-01-15T15:42:00Z'), person('u2', 'Luis Analista', null), { ...person('u3', 'Eva Revocada', null), memberships: [{ membership_id: 'm-u3', organization: ORG_ENVIA, status: 'REVOKED', roles: ['ORG_ANALYST'] }] }]));
    });
    http.match((r: HttpRequest<unknown>) => r.url === `${API}/users/invitations`).forEach((r) => r.flush(page([], r.request.params.get('status') ? 3 : 0)));
    fixture.detectChanges();
  });

  it('el resumen de una línea muestra los totales del servidor, no el tamaño de la página visible', () => {
    expect(Array.from(el().querySelectorAll('[data-testid="users-summary"] li')).map((li) => li.textContent!.trim()).join(' · ')).toBe('8 usuarios · 5 activos · 3 invitaciones pendientes · 1 inactivo'); // total = activos + pendientes de aprobación + suspendidos
    expect(el().querySelector('.tiles')).toBeNull();
    expect(el().querySelectorAll('[data-testid^="tile-"]').length).toBe(0);
  });

  it('la tabla muestra usuario, correo, rol y último acceso; sin registro lo dice con honestidad', () => {
    const rows = Array.from(el().querySelectorAll('tbody tr')).map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));

    expect(rows[0]).toContain('Admin Propio');
    expect(rows[0]).toContain(`${SELF_ID}@envia.co`);
    expect(rows[0]).toContain('Analista');
    expect(rows[0]).toContain('15 ene 2025');
    expect(rows[1]).toContain('Sin accesos registrados');
  });

  const openMenu = (id: string): string[] => {
    el().querySelector<HTMLButtonElement>(`[data-testid="menu-${id}"]`)!.click();
    fixture.detectChanges();

    return Array.from(el().querySelectorAll('[role="menuitem"]')).map((b) => b.textContent!.trim());
  };

  it('el menú de cada fila ofrece «Editar»; suspender y revocar solo sobre las demás personas, no sobre la propia cuenta', () => {
    expect(openMenu(SELF_ID)).toEqual(['Editar']);
    expect(openMenu('u2')).toEqual(['Editar', 'Suspender', 'Revocar']);
  });

  it('a quien ya está revocado se le ofrece «Anular revocación» y «Eliminar»; anular pide confirmación y envía ACTIVE', async () => {
    expect(openMenu('u3')).toEqual(['Editar', 'Anular revocación', 'Eliminar']);
    const ask = spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(true);

    Array.from(el().querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find((b) => b.textContent!.trim() === 'Anular revocación')!.click();
    await fixture.whenStable();

    expect(ask.calls.mostRecent().args[0].message).toContain('Anular la revocación de la membresía');
    const patch = http.expectOne(`${API}/organizations/${ORG_ENVIA.id}/memberships/m-u3`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'ACTIVE' });
  });

  it('eliminar a quien ya está revocado pide confirmación y borra la membresía', async () => {
    openMenu('u3');
    const confirm = TestBed.inject(ConfirmService);
    spyOn(confirm, 'confirm').and.resolveTo(true);

    el().querySelector<HTMLButtonElement>('[data-testid="remove-u3"]')!.click();
    await fixture.whenStable();

    const req = http.expectOne(`${API}/organizations/${ORG_ENVIA.id}/memberships/m-u3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('en la cuenta propia el correo está bloqueado y solo se envía el nombre', () => {
    openMenu(SELF_ID);
    el().querySelector<HTMLButtonElement>(`[data-testid="edit-${SELF_ID}"]`)!.click();
    fixture.detectChanges();
    const email = el().querySelector<HTMLInputElement>('#usr-email')!;
    const name = el().querySelector<HTMLInputElement>('#usr-name')!;

    expect(email.disabled).toBe(true);
    name.value = 'Admin Renombrado'; name.dispatchEvent(new Event('input'));
    el().querySelector<HTMLFormElement>('dialog[aria-labelledby="edit-user-title"] form')!.dispatchEvent(new Event('submit'));

    const req = http.expectOne(`${API}/users/${SELF_ID}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ full_name: 'Admin Renombrado', email: undefined });
    req.flush({ data: person(SELF_ID, 'Admin Renombrado', null), meta: {} });
  });

  it('en otra persona se puede cambiar el correo y solo viaja lo que cambió', () => {
    openMenu('u2');
    el().querySelector<HTMLButtonElement>('[data-testid="edit-u2"]')!.click();
    fixture.detectChanges();
    const email = el().querySelector<HTMLInputElement>('#usr-email')!;

    expect(email.disabled).toBe(false);
    email.value = ' NUEVO@Envia.co '; email.dispatchEvent(new Event('input'));
    el().querySelector<HTMLFormElement>('dialog[aria-labelledby="edit-user-title"] form')!.dispatchEvent(new Event('submit'));

    const req = http.expectOne(`${API}/users/u2`);
    expect(req.request.body).toEqual({ full_name: undefined, email: 'nuevo@envia.co' });
    req.flush({ data: person('u2', 'Luis Analista', null), meta: {} });
  });

  it('pide 6 registros por página y el paginador resume con puntos suspensivos', () => {
    const component = fixture.componentInstance as unknown as { pageNumbers(c: number, t: number): (number | null)[] };

    expect(component.pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(component.pageNumbers(1, 12)).toEqual([1, 2, null, 12]);
    expect(component.pageNumbers(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
    expect(component.pageNumbers(12, 12)).toEqual([1, null, 11, 12]);
  });

  it('un elemento del resumen filtra la tabla en el servidor por el estado de la membresía', () => {
    el().querySelector<HTMLButtonElement>('[data-testid="summary-inactive"]')!.click();

    const req = http.expectOne((r) => r.url === `${API}/users` && r.params.get('membership_status') === 'SUSPENDED' && r.params.get('page_size') === '6');
    req.flush(page([]));
    fixture.detectChanges();

    expect(el().textContent).toContain('Ningún usuario coincide');
  });
});

describe('Usuarios y accesos: resumen, roles y ajuste a la pantalla', () => {
  let fixture: ComponentFixture<UsersComponent>;
  let http: HttpTestingController;
  let frame: HTMLElement | undefined;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (selector: string): string => (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** Los elementos del resumen separados por « · » (el separador es CSS, no texto). */
  const summary = (): string => Array.from(el().querySelectorAll('[data-testid="users-summary"] li')).map((li) => li.textContent!.trim()).join(' · ');
  const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));
  const people = (n: number) => Array.from({ length: n }, (_, i) => person(`u${i}`, `Persona ${i}`, null));
  const usersRequests = () => http.match((r: HttpRequest<unknown>) => r.url === `${API}/users`).filter((r) => !r.cancelled);

  /** Monta la pantalla (opcionalmente dentro de un `<main>` de alto fijo como el del shell en modo fit). */
  function mount(height?: number): void {
    TestBed.configureTestingModule({ imports: [UsersComponent], providers: [...provideTestApp(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    fixture = TestBed.createComponent(UsersComponent);

    if (height) {
      frame = document.createElement('main');
      frame.style.cssText = `position: fixed; left: 0; top: 0; width: 1100px; height: ${height}px; box-sizing: border-box; padding: 14px 28px 16px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
    }

    fixture.detectChanges();
  }

  function answer(totals: Record<string, number>, invitations: number, items: unknown[] = []): void {
    usersRequests().forEach((r) => {
      const status = r.request.params.get('membership_status');
      r.flush(status ? page([], totals[status] ?? 0) : page(items, Object.values(totals).reduce((a, b) => a + b, 0)));
    });
    http.match((r: HttpRequest<unknown>) => r.url === `${API}/users/invitations`).filter((r) => !r.cancelled).forEach((r) => r.flush(page([], r.request.params.get('status') ? invitations : 0)));
    fixture.detectChanges();
  }

  afterEach(() => {
    frame?.remove();
    frame = undefined;
  });

  it('con 1 usuario, 1 activo y 0 invitaciones usa el singular y omite «inactivos»', () => {
    mount();
    answer({ ACTIVE: 1, PENDING: 0, SUSPENDED: 0 }, 0, people(1));

    expect(summary()).toBe('1 usuario · 1 activo · 0 invitaciones pendientes');
    expect(el().querySelector('[data-testid="summary-inactive"]')).toBeNull();
  });

  it('el resumen de seis personas se lee «6 usuarios · 6 activos · 0 invitaciones pendientes»', () => {
    mount();
    answer({ ACTIVE: 6, PENDING: 0, SUSPENDED: 0 }, 0, people(6));

    expect(summary()).toBe('6 usuarios · 6 activos · 0 invitaciones pendientes');
  });

  it('los conteos de cuatro cifras llevan separador de miles es-CO', () => {
    mount();
    answer({ ACTIVE: 1500, PENDING: 400, SUSPENDED: 26 }, 1200, people(3));

    expect(summary()).toBe('1.926 usuarios · 1.500 activos · 1.200 invitaciones pendientes · 26 inactivos');
    expect(text('.foot')).not.toMatch(/\b1926\b/);
  });

  it('«usuarios» limpia los filtros y «activos» filtra por estado', () => {
    mount();
    answer({ ACTIVE: 2, PENDING: 0, SUSPENDED: 0 }, 1, people(2));

    el().querySelector<HTMLButtonElement>('[data-testid="summary-active"]')!.click();
    const req = http.expectOne((r: HttpRequest<unknown>) => r.url === `${API}/users` && r.params.get('membership_status') === 'ACTIVE' && !!r.params.get('page_size'));
    req.flush(page([]));
    el().querySelector<HTMLButtonElement>('[data-testid="summary-invitations"]')!.click();
    fixture.detectChanges();

    expect(el().querySelector('#panel-inv')).not.toBeNull();
  });

  it('las tarjetas de roles viven en «Roles y permisos» y la pestaña «Usuarios» solo muestra la tabla', () => {
    mount();
    answer({ ACTIVE: 2, PENDING: 0, SUSPENDED: 0 }, 0, people(2));

    expect(el().querySelector('.roles')).toBeNull();
    expect(el().querySelector('#panel-users table')).not.toBeNull();

    el().querySelector<HTMLButtonElement>('#tab-roles')!.click();
    fixture.detectChanges();

    expect(Array.from(el().querySelectorAll('#panel-roles .rc strong')).map((n) => n.textContent!.trim())).toEqual(['Administrador', 'Analista', 'Consulta']);
    expect(el().querySelector('#panel-users')).toBeNull();
  });

  it('la ruta pide fit', () => {
    const route = routes.flatMap((r) => r.children ?? []).find((r) => r.path === 'usuarios' && r.data?.['breadcrumb'] === 'Usuarios y accesos')!;

    expect(route.data!['fit']).toBeTrue();
  });

  describe('filas por página según el alto disponible', () => {
    it('userRowsFor cuenta filas de 56 px y se mantiene entre 3 y 25', () => {
      expect(userRowsFor(0)).toBe(3);
      expect(userRowsFor(120 + 56 * 6)).toBe(6);
      expect(userRowsFor(120 + 56 * 6 + 55)).toBe(6);
      expect(userRowsFor(100000)).toBe(25);
    });

    for (const innerHeight of [800, 900]) {
      it(`a ${innerHeight} px de alto la tabla cabe sin scroll, con filas fijas y paginador visible`, async () => {
        mount(innerHeight - 94);
        await pause();

        // Con la pantalla ya medida, la lista se pide con las filas que caben.
        const pending = usersRequests();
        const list = pending.filter((r) => !r.request.params.get('membership_status')).pop();
        const anchorTop = el().querySelector('.anchor')!.getBoundingClientRect().top - frame!.getBoundingClientRect().top;
        const expected = userRowsFor(frame!.clientHeight - 16 - anchorTop);

        expect(list).withContext('pide la lista con el tamaño medido').toBeDefined();
        expect(list!.request.params.get('page_size')).toBe(String(expected));
        pending.filter((r) => r !== list).forEach((r) => r.flush(page([], 40)));
        http.match((r: HttpRequest<unknown>) => r.url === `${API}/users/invitations`).filter((r) => !r.cancelled).forEach((r) => r.flush(page([], 0)));
        list!.flush({ data: people(expected), meta: { pagination: { page: 1, page_size: expected, total: 40, total_pages: Math.ceil(40 / expected), has_next: true, has_previous: false } } });
        fixture.detectChanges();
        await pause();

        const rows = Array.from(el().querySelectorAll('tbody tr'));
        const top = frame!.getBoundingClientRect().top;
        const footBottom = el().querySelector('.foot')!.getBoundingClientRect().bottom - top;

        console.info(`[fit ${innerHeight}px] usuarios: ${rows.length} filas; scrollHeight ${frame!.scrollHeight} <= ${frame!.clientHeight}; pie termina en ${Math.round(footBottom)}`);
        expect(rows.length).toBe(expected);
        expect(new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height))).size).withContext('todas las filas miden lo mismo').toBe(1);
        expect(Math.round(rows[0].getBoundingClientRect().height)).toBe(56);
        expect(frame!.scrollHeight).toBeLessThanOrEqual(frame!.clientHeight);
        expect(footBottom).toBeLessThanOrEqual(frame!.clientHeight - 16);
      });
    }
  });
});
