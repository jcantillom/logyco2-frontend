import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestApp } from '../../../testing/providers';
import { ForgotPasswordComponent } from './forgot-password.component';

const URL = 'http://api.test/api/v1/auth/password-reset/request';

describe('ForgotPasswordComponent (pedir el enlace para recuperar la contraseña)', () => {
  let fixture: ComponentFixture<ForgotPasswordComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (selector: string): HTMLElement | null => el().querySelector<HTMLElement>(selector);
  const type = (value: string): void => { const input = q('#forgot-email') as HTMLInputElement; input.value = value; input.dispatchEvent(new Event('input')); };
  const submit = (): void => { q('form')!.dispatchEvent(new Event('submit')); fixture.detectChanges(); };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ForgotPasswordComponent], providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ForgotPasswordComponent);
    fixture.detectChanges();
  });

  it('no llama al backend con un correo vacío o inválido y dice por qué', () => {
    submit();
    expect(el().textContent).toContain('Ingresa tu correo electrónico.');

    type('no-es-correo'); submit();
    expect(el().textContent).toContain('El correo no tiene un formato válido.');
    http.expectNone(URL);
  });

  it('envía el correo sin espacios, muestra «Enviando…» y evita el doble envío', () => {
    type('  ana@example.com '); submit();
    const button = q('[data-testid="forgot-submit"]') as HTMLButtonElement;

    expect(button.textContent).toContain('Enviando…');
    expect(button.disabled).toBeTrue();
    submit();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'ana@example.com' });
  });

  it('al aceptar muestra el mensaje anti-enumeración, la vigencia, qué hacer si no llega y el regreso al login', () => {
    type('ana@example.com'); submit();
    http.expectOne(URL).flush({ data: { accepted: true }, meta: {} }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();

    const sent = q('[data-testid="forgot-sent"]')!.textContent!;
    expect(sent).toContain('Si el correo corresponde a una cuenta, recibirás un mensaje con un enlace válido por 30 minutos');
    expect(sent).not.toContain('ana@example.com'); // nunca confirma ni descarta el correo
    expect(q('[data-testid="forgot-help"]')!.textContent).toContain('spam');
    expect(q('[data-testid="forgot-help"]')!.textContent).toContain('un minuto');
    expect(q('[data-testid="forgot-back"]')!.textContent).toContain('Volver a iniciar sesión');
    expect(q('[data-testid="forgot-back"]')!.getAttribute('href')).toBe('/login');
    expect(q('form')).toBeNull();
  });

  it('permite pedir otro enlace desde la confirmación', () => {
    type('ana@example.com'); submit();
    http.expectOne(URL).flush({ data: { accepted: true }, meta: {} }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    q('[data-testid="forgot-again"]')!.click();
    fixture.detectChanges();

    expect(q('form')).not.toBeNull();
    expect(q('[data-testid="forgot-sent"]')).toBeNull();
  });

  it('429: «Demasiados intentos, espera unos minutos» dentro de la pantalla y el formulario sigue disponible', () => {
    type('ana@example.com'); submit();
    http.expectOne(URL).flush({ error: { code: 'TOO_MANY_REQUESTS', message: 'x' } }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(q('[data-testid="forgot-error"]')!.textContent).toContain('Demasiados intentos, espera unos minutos');
    expect((q('[data-testid="forgot-submit"]') as HTMLButtonElement).disabled).toBeFalse();
    expect(q('[data-testid="forgot-sent"]')).toBeNull();
  });

  it('503 PASSWORD_RESET_DISABLED: avisa que la función no está habilitada en este ambiente', () => {
    type('ana@example.com'); submit();
    http.expectOne(URL).flush({ error: { code: 'PASSWORD_RESET_DISABLED', message: 'x' } }, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(q('[data-testid="forgot-error"]')!.textContent).toContain('La recuperación de contraseña no está habilitada en este ambiente; contacta al administrador.');
  });

  it('sin conexión muestra el error de red', () => {
    type('ana@example.com'); submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    fixture.detectChanges();

    expect(q('[data-testid="forgot-error"]')!.textContent).toContain('No fue posible comunicarse con el servidor');
  });
});
