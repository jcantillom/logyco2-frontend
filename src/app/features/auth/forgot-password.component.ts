import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toAppError } from '../../core/errors/http-error-mapper';
import { PasswordResetRepository } from '../../domain/repositories/password-reset.repositories';
import { AuthCardComponent } from './auth-card.component';

const RATE_LIMITED_MESSAGE = 'Demasiados intentos, espera unos minutos antes de volver a pedir el enlace.';

/**
 * «¿Olvidaste tu contraseña?»: pide el enlace de restablecimiento. El backend responde siempre lo mismo, exista o no el correo
 * (anti-enumeración; el enlace dura 30 minutos, lo decide el servidor), así que la pantalla tampoco lo insinúa: confirma que «si corresponde a una cuenta» llegará un mensaje.
 */
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-card heading="Recupera tu contraseña">
      @if (sent()) {
        <div class="alert alert-success" role="status" data-testid="forgot-sent">
          <div>
            <strong>Si el correo corresponde a una cuenta, recibirás un mensaje con un enlace válido por 30 minutos.</strong>
            <div class="small">Con ese enlace podrás elegir una contraseña nueva.</div>
          </div>
        </div>
        <p class="muted small" data-testid="forgot-help">
          ¿No llega? Revisa la carpeta de correo no deseado (spam). Si pasado un minuto no lo ves, puedes pedirlo de nuevo.
        </p>
        <button type="button" class="btn btn-secondary" data-testid="forgot-again" (click)="sent.set(false)">Pedir otro enlace</button>
        <a class="btn btn-primary" routerLink="/login" data-testid="forgot-back">Volver a iniciar sesión</a>
      } @else {
        <p class="muted">Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.</p>
        @if (error(); as message) {
          <div class="alert alert-danger" role="alert" data-testid="forgot-error"><div>{{ message }}</div></div>
        }
        <form class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="forgot-email">Correo electrónico</label>
            <input id="forgot-email" class="input" type="email" formControlName="email" autocomplete="username" inputmode="email" spellcheck="false" autocapitalize="none"
              [attr.aria-invalid]="invalid()" [attr.aria-describedby]="invalid() ? 'forgot-email-error' : null" />
            @if (invalid()) {
              <span id="forgot-email-error" class="field-error">{{ form.controls.email.hasError('required') ? 'Ingresa tu correo electrónico.' : 'El correo no tiene un formato válido.' }}</span>
            }
          </div>
          <button type="submit" class="btn btn-primary" data-testid="forgot-submit" [disabled]="sending()" [attr.aria-busy]="sending()">{{ sending() ? 'Enviando…' : 'Enviar enlace' }}</button>
        </form>
        <a class="small" routerLink="/login" data-testid="forgot-cancel">Volver a iniciar sesión</a>
      }
    </app-auth-card>
  `,
})
export class ForgotPasswordComponent {
  private readonly repository = inject(PasswordResetRepository);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal('');

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  protected invalid(): boolean {
    const control = this.form.controls.email;

    return control.invalid && (control.touched || control.dirty);
  }

  protected submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid || this.sending()) return;

    this.sending.set(true);
    this.error.set('');
    this.repository.request(this.form.getRawValue().email.trim()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.sending.set(false);
        this.sent.set(true);
      },
      error: (failure: unknown) => {
        const app = toAppError(failure);
        this.sending.set(false);
        this.error.set(app.kind === 'rate-limited' ? RATE_LIMITED_MESSAGE : app.message);
      },
    });
  }
}
