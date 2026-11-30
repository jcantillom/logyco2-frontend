import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { pagedBody, summaryDto, vehicleDto, VEHICLES_ORG_URL } from '../../../testing/vehicles';
import { viewDto } from '../../../testing/vehicle-efficiency';
import { SessionStore } from '../../core/auth/session.store';
import { VehicleDto, VehicleProviderDto } from '../../infrastructure/dto/vehicles.dto';
import { catalogDto } from '../emissions/emissions.fixtures';
import { VehiclesComponent } from './vehicles.component';

const PROVIDERS = `${VEHICLES_ORG_URL}/vehicles/providers`;
const providerDto = (over: Partial<VehicleProviderDto> = {}): VehicleProviderDto => ({
  provider_tax_id: '900123456',
  provider_tax_id_normalized: '900123456',
  provider_name: 'Transportes Sur',
  vehicles: 3,
  active_vehicles: 2,
  provider_status: 'REGISTERED_NOT_LINKED',
  kg_co2: 1234.5,
  trips: 1040,
  ...over,
});

const componentCss = (): string[] => Array.from(document.querySelectorAll('style')).map((s) => (s.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' '));

describe('Mis vehículos: pestaña Proveedores', () => {
  let fixture: ComponentFixture<VehiclesComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const providersRequest = (): TestRequest => http.expectOne((r) => r.url === PROVIDERS);

  function render(roles: string[] = ['ORG_ADMIN'], items: VehicleDto[] = [vehicleDto()]): void {
    TestBed.configureTestingModule({ imports: [VehiclesComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VehiclesComponent);
    fixture.detectChanges();
    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/summary`).flush({ data: summaryDto });
    http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles`).flush(pagedBody(items));
    http.expectOne('http://api.test/api/v1/emissions/vehicles').flush({ data: catalogDto() });
    fixture.detectChanges();
    http.match((r) => /\/efficiency$/.test(r.url) && r.params.get('page_size') === '1').forEach((r) => r.flush({ data: viewDto() }));
    fixture.detectChanges();
  }

  function openProviders(): TestRequest {
    q<HTMLButtonElement>('#veh-tab-providers')!.click();
    fixture.detectChanges();

    return providersRequest();
  }

  it('hay dos pestañas, «Vehículos» (por defecto) y «Proveedores»; el panel tiene su rol y la pestaña activa lo nombra', () => {
    render();

    expect(Array.from(el().querySelectorAll('[role="tab"]')).map((t) => t.textContent!.trim())).toEqual(['Vehículos', 'Proveedores']);
    expect(q('[data-testid="vehicle-table"]')).not.toBeNull();
    expect(q('#veh-panel')!.getAttribute('role')).toBe('tabpanel');
    expect(q('#veh-panel')!.getAttribute('aria-labelledby')).toBe('veh-tab-vehicles');
  });

  it('al abrir Proveedores pide /vehicles/providers con include_emissions y sin periodo (todo el historial), y muestra la tabla con datos del servidor', () => {
    render();
    const req = openProviders();

    expect(req.request.params.get('include_emissions')).toBe('true');
    expect(req.request.params.has('from')).toBeFalse();
    expect(text('app-vehicle-providers [aria-busy="true"], app-vehicle-providers [role="status"]')).toContain('Cargando');
    req.flush(pagedBody([providerDto(), providerDto({ provider_tax_id: null, provider_tax_id_normalized: null, provider_name: 'Solo Nombre', provider_status: 'UNKNOWN_PROVIDER', kg_co2: null, trips: null, vehicles: 1, active_vehicles: 1 })], 2));
    fixture.detectChanges();

    expect(Array.from(el().querySelectorAll('[data-testid="providers-table"] thead th')).map((th) => th.textContent!.trim())).toEqual(['NIT', 'Proveedor', 'Vehículos', 'Estado', 'kg CO₂', 'Viajes']);
    const rows = Array.from(el().querySelectorAll('[data-testid="provider-row"]'));
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('900123456');
    expect(rows[0].textContent).toContain('Transportes Sur');
    expect(rows[0].textContent).toContain('3');
    expect(rows[0].textContent).toContain('2 activos');
    expect(rows[0].querySelector('app-status-badge')!.textContent!.trim()).toBe('En LoGyCO₂, sin vincular');
    expect(rows[0].querySelector('[data-testid="provider-kg"]')!.textContent!.trim()).toBe('1.235');
    expect(rows[0].querySelector('[data-testid="provider-trips"]')!.textContent!.trim()).toBe('1.040');
    // Sin dato (null) nunca es 0.
    expect(rows[1].querySelector('[data-testid="provider-kg"]')!.textContent!.trim()).toBe('—');
    expect(rows[1].querySelector('[data-testid="provider-trips"]')!.textContent!.trim()).toBe('—');
    expect(rows[1].textContent).toContain('1 activo');
    expect(rows[1].querySelector('app-status-badge')!.textContent!.trim()).toBe('No está en LoGyCO₂');
  });

  it('cambiar el periodo envía from y to juntos', () => {
    render();
    openProviders().flush(pagedBody([providerDto()]));
    fixture.detectChanges();

    const select = q<HTMLSelectElement>('[data-testid="period-select"]')!;
    select.value = 'year';
    select.dispatchEvent(new Event('change'));
    const req = providersRequest();

    expect(req.request.params.get('from')).toMatch(/^\d{4}-01-01$/);
    expect(req.request.params.get('to')).toMatch(/^\d{4}-12-31$/);
    req.flush(pagedBody([providerDto()]));
  });

  it('pagina conservando el periodo', () => {
    render();
    openProviders().flush(pagedBody([providerDto()], 25));
    fixture.detectChanges();

    expect(text('app-pagination')).toContain('Página 1 de 3 · 25 registros');
    (Array.from(el().querySelectorAll('app-pagination button')).find((b) => b.textContent!.includes('Siguiente')) as HTMLButtonElement).click();
    const next = providersRequest();

    expect(next.request.params.get('page')).toBe('2');
    next.flush(pagedBody([providerDto()], 25, 10, 2));
  });

  it('sin proveedores explica cómo declararlos y ofrece «Registrar vehículo» con vehicles:manage', () => {
    render();
    openProviders().flush(pagedBody([], 0));
    fixture.detectChanges();

    expect(text('[data-testid="providers-empty"]')).toContain('Aún no tienes proveedores.');
    expect(text('[data-testid="providers-empty"]')).toContain('Declara la propiedad de tus vehículos como contratada, de terceros o subcontratada e indica el NIT del proveedor.');
    q<HTMLButtonElement>('[data-testid="providers-register"]')!.click();
    fixture.detectChanges();
    expect(q('dialog[data-testid="vehicle-form"]')).not.toBeNull();
  });

  it('un rol de solo lectura ve el vacío sin acción', () => {
    render(['ORG_VIEWER']);
    openProviders().flush(pagedBody([], 0));
    fixture.detectChanges();

    expect(q('[data-testid="providers-empty"]')).not.toBeNull();
    expect(q('[data-testid="providers-register"]')).toBeNull();
  });

  it('si falla muestra el error con «Reintentar» y reintenta', () => {
    render();
    openProviders().flush({ error: { code: 'INTERNAL_ERROR' } }, { status: 500, statusText: 'x' });
    fixture.detectChanges();

    expect(q('app-vehicle-providers [role="alert"]')).not.toBeNull();
    q<HTMLButtonElement>('app-vehicle-providers [role="alert"] button')!.click();
    providersRequest().flush(pagedBody([providerDto()]));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="provider-row"]').length).toBe(1);
  });

  it('volver a «Vehículos» muestra el inventario', () => {
    render();
    openProviders().flush(pagedBody([providerDto()]));
    fixture.detectChanges();
    q<HTMLButtonElement>('#veh-tab-vehicles')!.click();
    fixture.detectChanges();

    expect(q('[data-testid="vehicle-table"]')).not.toBeNull();
    expect(q('[data-testid="providers-table"]')).toBeNull();
  });

  it('el CSS de la pestaña usa solo tokens: sin hexadecimales ni rgb()', () => {
    render();
    openProviders().flush(pagedBody([providerDto()]));
    fixture.detectChanges();
    const own = componentCss().filter((c) => c.includes('.c-nit'));

    expect(own.length).toBe(1);
    expect(own.join('\n')).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
    expect(own.join('\n')).not.toMatch(/rgb\(/);
  });
});
