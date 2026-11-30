import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { vehicleDetailDto, vehicleDto, VEHICLES_ORG_URL } from '../../../testing/vehicles';
import { SessionStore } from '../../core/auth/session.store';
import { VehicleDetailDto } from '../../infrastructure/dto/vehicles.dto';
import { toVehicleDetail } from '../../infrastructure/mappers/vehicles.mappers';
import { catalogDto } from '../emissions/emissions.fixtures';
import { VehicleFormComponent } from './vehicle-form.component';

describe('VehicleFormComponent: propiedad y proveedor', () => {
  let fixture: ComponentFixture<VehicleFormComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const set = (id: string, value: string): void => {
    const control = q<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;

    control.value = value;
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input'));
    fixture.detectChanges();
  };

  function open(detail: VehicleDetailDto | null = null): void {
    TestBed.configureTestingModule({ imports: [VehicleFormComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VehicleFormComponent);
    if (detail) fixture.componentRef.setInput('vehicle', toVehicleDetail(detail));
    fixture.detectChanges();
    http.expectOne('http://api.test/api/v1/emissions/vehicles').flush({ data: catalogDto() });
    fixture.detectChanges();
  }

  const thirdParty = (over: Partial<VehicleDetailDto> = {}): VehicleDetailDto =>
    vehicleDetailDto({ ownership: 'THIRD_PARTY', ghg_scope: 'SCOPE_3_CAT4', provider_tax_id: '900.123.456', provider_name: 'Transportes Sur', ...over });

  it('los campos del proveedor solo aparecen con propiedad contratada, de terceros o subcontratada', () => {
    open();

    expect(q('[data-testid="provider-tax-id"]')).toBeNull();
    for (const ownership of ['OWN', 'UNKNOWN']) {
      set('vf-ownership', ownership);
      expect(q('[data-testid="provider-name"]')).withContext(ownership).toBeNull();
    }
    for (const ownership of ['CONTRACTED', 'THIRD_PARTY', 'SUBCONTRACTED']) {
      set('vf-ownership', ownership);
      expect(q('[data-testid="provider-tax-id"]')).withContext(ownership).not.toBeNull();
      expect(q('[data-testid="provider-name"]')).withContext(ownership).not.toBeNull();
    }
    expect(text('label[for="vf-provider-tax"]')).toBe('NIT del proveedor');
    expect(text('label[for="vf-provider-name"]')).toBe('Nombre del proveedor');
  });

  it('los topes del servidor (NIT ≤ 40, nombre ≤ 200) van en maxlength y se validan', () => {
    open();
    set('vf-ownership', 'CONTRACTED');

    expect(q('#vf-provider-tax')!.getAttribute('maxlength')).toBe('40');
    expect(q('#vf-provider-name')!.getAttribute('maxlength')).toBe('200');
    set('vf-provider-tax', 'x'.repeat(41));
    q('#vf-provider-tax')!.dispatchEvent(new Event('blur'));
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();
    fixture.detectChanges();

    expect(text('#vf-provider-tax-err')).toBe('Usa como máximo 40 caracteres.');
    http.expectNone({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` });
  });

  it('registra con propiedad y proveedor; con propiedad propia no envía proveedor aunque se haya escrito antes', () => {
    open();
    set('vf-plate', 'ABC123');
    set('vf-ownership', 'THIRD_PARTY');
    set('vf-provider-tax', ' 900.123.456-7 ');
    set('vf-provider-name', 'Transportes Sur');
    set('vf-ownership', 'OWN');
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();

    const own = http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` });
    expect(own.request.body).toEqual({ plate: 'ABC123', ownership: 'OWN' });
    own.flush({ data: vehicleDto() }, { status: 201, statusText: 'Created' });
  });

  it('avisa que el NIT se reconoce con o sin dígito de verificación y lo envía tal como se escribió', () => {
    open();
    set('vf-plate', 'ABC123');
    set('vf-ownership', 'CONTRACTED');
    set('vf-provider-tax', '900.123.464-7');

    expect(text('[data-testid="provider-tax-id-hint"]')).toContain('Con o sin dígito de verificación');
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();

    const req = http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` });
    expect(req.request.body).toEqual({ plate: 'ABC123', ownership: 'CONTRACTED', provider_tax_id: '900.123.464-7' });  // la normalización es del servidor
    req.flush({ data: vehicleDto() }, { status: 201, statusText: 'Created' });
  });

  it('registra un vehículo contratado con el NIT y el nombre recortados', () => {
    open();
    set('vf-plate', 'ABC123');
    set('vf-ownership', 'CONTRACTED');
    set('vf-provider-tax', ' 900123456 ');
    set('vf-provider-name', ' Transportes Sur ');
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();

    const req = http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` });
    expect(req.request.body).toEqual({ plate: 'ABC123', ownership: 'CONTRACTED', provider_tax_id: '900123456', provider_name: 'Transportes Sur' });
    req.flush({ data: vehicleDto() }, { status: 201, statusText: 'Created' });
  });

  it('422 INVALID_PROVIDER_TAX_ID: el mensaje queda bajo «NIT del proveedor» y el diálogo sigue abierto', () => {
    open();
    set('vf-plate', 'ABC123');
    set('vf-ownership', 'CONTRACTED');
    set('vf-provider-tax', '---');
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();
    http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` }).flush({ error: { code: 'INVALID_PROVIDER_TAX_ID', details: [{ field: 'body.provider_tax_id' }] } }, { status: 422, statusText: 'x' });
    fixture.detectChanges();

    expect(text('#vf-provider-tax-err')).toContain('El NIT del proveedor no es válido');
    expect(q('#vf-provider-tax')!.getAttribute('aria-invalid')).toBe('true');
    expect(q<HTMLDialogElement>('dialog')!.open).toBeTrue();
  });

  it('422 PROVIDER_REQUIRES_THIRD_PARTY_OWNERSHIP: el mensaje queda bajo «Propiedad»', () => {
    open();
    set('vf-plate', 'ABC123');
    set('vf-ownership', 'CONTRACTED');
    set('vf-provider-name', 'Transportes Sur');
    q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();
    http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` }).flush({ error: { code: 'PROVIDER_REQUIRES_THIRD_PARTY_OWNERSHIP', details: [{ field: 'ownership' }] } }, { status: 422, statusText: 'x' });
    fixture.detectChanges();

    expect(text('#vf-ownership-err')).toContain('El proveedor solo aplica a vehículos contratados, de terceros o subcontratados');
  });

  describe('edición', () => {
    it('muestra el proveedor actual y solo envía lo que cambió; vaciar un campo envía null', () => {
      open(thirdParty());

      expect((q('#vf-provider-tax') as HTMLInputElement).value).toBe('900.123.456');
      expect((q('#vf-provider-name') as HTMLInputElement).value).toBe('Transportes Sur');
      set('vf-provider-name', '');
      q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();

      const req = http.expectOne({ method: 'PATCH', url: `${VEHICLES_ORG_URL}/vehicles/veh-1` });
      expect(req.request.body).toEqual({ provider_name: null });
      req.flush({ data: vehicleDto() });
    });

    it('al pasar a propia limpia el proveedor (null) en la misma solicitud y lo avisa', () => {
      open(thirdParty());
      set('vf-ownership', 'OWN');

      expect(q('[data-testid="provider-tax-id"]')).toBeNull();
      expect(text('[data-testid="provider-clear-note"]')).toContain('se quitarán el NIT y el nombre del proveedor');
      q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();

      const req = http.expectOne({ method: 'PATCH', url: `${VEHICLES_ORG_URL}/vehicles/veh-1` });
      expect(req.request.body).toEqual({ ownership: 'OWN', provider_tax_id: null, provider_name: null });
      req.flush({ data: vehicleDto() });
    });

    it('un vehículo sin proveedor que pasa a propio no envía nulls ni avisa', () => {
      open(vehicleDetailDto({ ownership: 'UNKNOWN' }));
      set('vf-ownership', 'OWN');

      expect(q('[data-testid="provider-clear-note"]')).toBeNull();
      q<HTMLButtonElement>('[data-testid="save-vehicle"]')!.click();
      const req = http.expectOne({ method: 'PATCH', url: `${VEHICLES_ORG_URL}/vehicles/veh-1` });
      expect(req.request.body).toEqual({ ownership: 'OWN' });
      req.flush({ data: vehicleDto() });
    });
  });
});
