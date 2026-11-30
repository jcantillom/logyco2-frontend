import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTestApp } from '../../../testing/providers';
import { PasswordResetRepository } from '../../domain/repositories/password-reset.repositories';

const API = 'http://api.test/api/v1/auth/password-reset';

describe('HttpPasswordResetRepository (recuperar contraseña)', () => {
  let http: HttpTestingController;
  let repository: PasswordResetRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(PasswordResetRepository);
  });

  it('request: POST con el correo y resuelve sin datos (202 «accepted»)', () => {
    let done = false;
    repository.request('ana@example.com').subscribe((value) => { expect(value).toBeUndefined(); done = true; });

    const req = http.expectOne(`${API}/request`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'ana@example.com' });
    req.flush({ data: { accepted: true }, meta: {} }, { status: 202, statusText: 'Accepted' });
    expect(done).toBeTrue();
  });

  it('validate: POST con el código en el cuerpo y mapea el correo enmascarado', () => {
    let hint = '';
    repository.validate('abc').subscribe((check) => (hint = check.emailHint));

    const req = http.expectOne(`${API}/validate`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ code: 'abc' });
    req.flush({ data: { valid: true, email_hint: 'j***@gmail.com' }, meta: {} });
    expect(hint).toBe('j***@gmail.com');
  });

  it('confirm: POST con code y new_password (snake_case) y resuelve con el 204 sin cuerpo', () => {
    let done = false;
    repository.confirm('abc', 'Clave-Segura-2026!').subscribe({ complete: () => (done = true) });

    const req = http.expectOne(`${API}/confirm`);
    expect(req.request.method).toBe('POST');
    expect(req.request.url).not.toContain('Clave');
    expect(req.request.body).toEqual({ code: 'abc', new_password: 'Clave-Segura-2026!' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBeTrue();
  });
});
