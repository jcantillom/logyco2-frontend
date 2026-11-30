import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { provideTestApp } from '../../../testing/providers';
import { ResetPasswordComponent } from './reset-password.component';

const API = 'http://api.test/api/v1/auth/password-reset';
const CODE = 'r'.repeat(43);
const PASSWORD = 'Clave-Segura-2026!';

describe('ResetPasswordComponent (restablecer con el enlace del correo)', () => {
  let fixture: ComponentFixture<ResetPasswordComponent>;
  let http: HttpTestingController;
  let replaceState: jasmine.Spy;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (selector: string): HTMLElement | null => el().querySelector<HTMLElement>(selector);
  const type = (id: string, value: string): void => { const input = q(`#${id}`) as HTMLInputElement; input.value = value; input.dispatchEvent(new Event('input')); };
  const submit = (): void => { q('form')!.dispatchEvent(new Event('submit')); fixture.detectChanges(); };
  const failWith = (code: string, httpStatus: number): void => {
    http.expectOne(`${API}/confirm`).flush({ error: { code, message: 'x' } }, { status: httpStatus, statusText: 'Error' });
    fixture.detectChanges();
  };

  function create(fragment: string | null = `codigo=${CODE}`): void {
    TestBed.configureTestingModule({ imports: [ResetPasswordComponent], providers: [...provideTestApp(), { provide: ActivatedRoute, useValue: { snapshot: { fragment } } }] });
    http = TestBed.inject(HttpTestingController);
    replaceState = spyOn(TestBed.inject(Location), 'replaceState');
    fixture = TestBed.createComponent(ResetPasswordComponent);
    fixture.detectChanges();
  }
  const valid = (): void => {
    http.expectOne(`${API}/validate`).flush({ data: { valid: true, email_hint: 'j***@gmail.com' }, meta: {} });
    fixture.detectChanges();
  };
  const fill = (password = PASSWORD, confirm = PASSWORD): void => { type('reset-password', password); type('reset-confirm', confirm); fixture.detectChanges(); };

  it('lee el código del fragmento, lo borra de la URL y lo valida por el cuerpo (nunca en la URL) mientras muestra «Validando…»', () => {
    create();

    expect(q('[data-testid="reset-checking"]')!.textContent).toContain('Validando tu enlace…');
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(String(replaceState.calls.mostRecent().args[0])).not.toContain('codigo');
    expect(String(replaceState.calls.mostRecent().args[0])).not.toContain(CODE);
    const req = http.expectOne(`${API}/validate`);
    expect(req.request.method).toBe('POST');
    expect(req.request.url).not.toContain(CODE);
    expect(req.request.body).toEqual({ code: CODE });
  });

  it('con el código válido muestra el correo enmascarado, las reglas y los campos que no autocompletan la contraseña anterior', () => {
    create(); valid();

    expect(q('[data-testid="reset-email"]')!.textContent).toBe('j***@gmail.com');
    expect(q('[data-testid="reset-rules"]')!.textContent).toContain('Mínimo 8 caracteres');
    expect(q('[data-testid="reset-rules"]')!.textContent).toContain('política de seguridad de LOGYCA');
    expect(q('#reset-password')!.getAttribute('autocomplete')).toBe('new-password');
    expect(q('#reset-confirm')!.getAttribute('autocomplete')).toBe('new-password');
    expect(q('#reset-password')!.getAttribute('type')).toBe('password');
  });

  it('sin código en el fragmento no llama al backend y ofrece pedir un enlace nuevo', () => {
    create(null);

    http.expectNone(`${API}/validate`);
    expect(q('[data-testid="reset-rejected"]')!.textContent).toContain('no es válido');
    expect(q('[data-testid="reset-new-link"]')!.getAttribute('href')).toBe('/recuperar-contrasena');
    expect(q('[data-testid="reset-new-link"]')!.textContent).toContain('Pedir un enlace nuevo');
  });

  for (const [code, httpStatus, text] of [['RESET_CODE_INVALID', 404, 'no es válido'], ['RESET_CODE_EXPIRED', 410, 'venció'], ['RESET_CODE_USED', 409, 'ya se usó']] as const) {
    it(`validar: ${code} explica el motivo y ofrece «Pedir un enlace nuevo»`, () => {
      create();
      http.expectOne(`${API}/validate`).flush({ error: { code, message: 'x' } }, { status: httpStatus, statusText: 'Error' });
      fixture.detectChanges();

      expect(q('[data-testid="reset-rejected"]')!.textContent).toContain(text);
      expect(q('[data-testid="reset-new-link"]')).not.toBeNull();
      expect(q('form')).toBeNull();
    });
  }

  it('validar: un fallo de servicio o de red se muestra y se puede reintentar sin perder el código', () => {
    create();
    http.expectOne(`${API}/validate`).error(new ProgressEvent('error'));
    fixture.detectChanges();

    expect(q('[data-testid="reset-failed"]')!.textContent).toContain('No fue posible comunicarse con el servidor');
    q('[data-testid="reset-retry"]')!.click();
    fixture.detectChanges();
    expect(q('[data-testid="reset-checking"]')).not.toBeNull();
    const retry = http.expectOne(`${API}/validate`);
    expect(retry.request.body).toEqual({ code: CODE });
    retry.flush({ data: { valid: true, email_hint: 'j***@gmail.com' }, meta: {} });
    fixture.detectChanges();
    expect(q('form')).not.toBeNull();
  });

  it('exige confirmación idéntica y mínimo 8 caracteres: no llama al backend y explica por qué', () => {
    create(); valid();

    fill(PASSWORD, 'otra'); submit();
    http.expectNone(`${API}/confirm`);
    expect(el().textContent).toContain('Las contraseñas no coinciden.');

    fill('corta', 'corta'); submit();
    http.expectNone(`${API}/confirm`);
    expect(el().textContent).toContain('La contraseña debe tener entre 8 y 128 caracteres.');
  });

  it('muestra y oculta la contraseña, y avisa si Bloq Mayús está activo', () => {
    create(); valid();
    const toggle = q('[data-testid="toggle-password"]') as HTMLButtonElement;

    toggle.click(); fixture.detectChanges();
    expect(q('#reset-password')!.getAttribute('type')).toBe('text');
    expect(q('#reset-confirm')!.getAttribute('type')).toBe('text');
    toggle.click(); fixture.detectChanges();
    expect(q('#reset-password')!.getAttribute('type')).toBe('password');

    const caps = new KeyboardEvent('keydown', { modifierCapsLock: true });
    q('#reset-password')!.dispatchEvent(caps); fixture.detectChanges();
    expect(q('[data-testid="caps-lock"]')!.textContent).toContain('Bloq Mayús');
  });

  it('cambia la contraseña: la envía solo en el cuerpo, muestra «Cambiando…» y luego el éxito sin dejar la contraseña en pantalla ni en el almacenamiento', () => {
    create(); valid();
    fill(); submit();

    expect(q('[data-testid="reset-submit"]')!.textContent).toContain('Cambiando…');
    const req = http.expectOne(`${API}/confirm`);
    expect(req.request.url).not.toContain(PASSWORD);
    expect(req.request.body).toEqual({ code: CODE, new_password: PASSWORD });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(q('[data-testid="reset-done"]')!.textContent).toContain('Tu contraseña fue cambiada. Ya puedes iniciar sesión.');
    expect(q('[data-testid="reset-corporate"]')!.textContent).toContain('contraseña corporativa de LOGYCA');
    expect(q('[data-testid="reset-corporate"]')!.textContent).toContain('otros servicios');
    expect(q('[data-testid="reset-login"]')!.getAttribute('href')).toBe('/login');
    expect(q('form')).toBeNull();
    expect(el().innerHTML).not.toContain(PASSWORD);
    expect(JSON.stringify({ ...localStorage })).not.toContain(PASSWORD);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(PASSWORD);
  });

  it('PASSWORD_POLICY_VIOLATION: explica la política dentro del formulario, que sigue disponible', () => {
    create(); valid();
    fill(); submit(); failWith('PASSWORD_POLICY_VIOLATION', 422);

    expect(q('[data-testid="reset-error"]')!.textContent).toContain('no cumple la política de seguridad de LOGYCA');
    expect(q('form')).not.toBeNull();
    expect((q('[data-testid="reset-submit"]') as HTMLButtonElement).disabled).toBeFalse();
  });

  for (const [code, httpStatus, text] of [
    ['PASSWORD_INVALID', 422, 'entre 8 y 128 caracteres'],
    ['AUTH_PROVIDER_ERROR', 502, 'respondió con un error'],
    ['PASSWORD_RESET_DISABLED', 503, 'no está habilitada en este ambiente'],
  ] as const) {
    it(`confirmar: ${code} se muestra dentro del formulario`, () => {
      create(); valid();
      fill(); submit(); failWith(code, httpStatus);

      expect(q('[data-testid="reset-error"]')!.textContent).toContain(text);
      expect(q('form')).not.toBeNull();
    });
  }

  for (const [code, httpStatus, text] of [['RESET_CODE_INVALID', 404, 'no es válido'], ['RESET_CODE_EXPIRED', 410, 'venció'], ['RESET_CODE_USED', 409, 'ya se usó']] as const) {
    it(`confirmar: ${code} lleva a «Pedir un enlace nuevo» y descarta lo escrito`, () => {
      create(); valid();
      fill(); submit(); failWith(code, httpStatus);

      expect(q('[data-testid="reset-rejected"]')!.textContent).toContain(text);
      expect(q('[data-testid="reset-new-link"]')).not.toBeNull();
      expect(q('form')).toBeNull();
      expect(el().innerHTML).not.toContain(PASSWORD);
    });
  }
});
