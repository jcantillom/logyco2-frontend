import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ERROR_MESSAGES } from '../../core/errors/error-catalog';
import { toAppError } from '../../core/errors/http-error-mapper';
import { PasswordResetRepository } from '../../domain/repositories/password-reset.repositories';
import { AuthCardComponent } from './auth-card.component';

/** Códigos con los que el backend rechaza el enlace: la persona debe pedir uno nuevo. */
const LINK_REJECTED: ReadonlySet<string> = new Set(['RESET_CODE_INVALID', 'RESET_CODE_EXPIRED', 'RESET_CODE_USED']);

const FIELDS = [
  { control: 'password', id: 'reset-password', label: 'Nueva contraseña' },
  { control: 'confirm', id: 'reset-confirm', label: 'Confirmar contraseña' },
] as const;

/** La confirmación debe ser idéntica a la nueva contraseña. */
const matches = (group: AbstractControl): ValidationErrors | null => (group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true });

/**
 * Restablecer la contraseña con el enlace del correo (el código viaja en el fragmento `#codigo=`, que se borra de la barra de direcciones).
 * La contraseña nueva solo existe en el formulario: no va a la URL, al almacenamiento del navegador ni a ningún registro, y se descarta al terminar.
 */
@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .pw { position: relative; }
      .pw .input { width: 100%; padding-right: 48px; }
      .pw button { position: absolute; top: 3px; right: 3px; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--c-mu); cursor: pointer; }
      .pw button:hover { background: rgb(81 83 74 / 8%); }
      .pw svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .caps { color: var(--c-warning); font-size: 0.85rem; font-weight: 600; }
    `,
  ],
  template: `
    <app-auth-card [heading]="phase() === 'done' ? 'Contraseña cambiada' : 'Elige una contraseña nueva'">
      @switch (phase()) {
        @case ('checking') { <p class="muted" role="status" data-testid="reset-checking">Validando tu enlace…</p> }

        @case ('rejected') {
          <div class="alert alert-warning" role="alert" data-testid="reset-rejected"><div>{{ message() }}</div></div>
          <a class="btn btn-primary" routerLink="/recuperar-contrasena" data-testid="reset-new-link">Pedir un enlace nuevo</a>
          <a class="small" routerLink="/login">Volver a iniciar sesión</a>
        }

        @case ('failed') {
          <div class="alert alert-danger" role="alert" data-testid="reset-failed"><div>{{ message() }}</div></div>
          <button type="button" class="btn btn-primary" data-testid="reset-retry" (click)="validate()">Reintentar</button>
          <a class="small" routerLink="/login">Volver a iniciar sesión</a>
        }

        @case ('form') {
          <p class="muted">Cuenta: <strong data-testid="reset-email">{{ emailHint() }}</strong></p>
          @if (error(); as text) { <div class="alert alert-danger" role="alert" data-testid="reset-error"><div>{{ text }}</div></div> }
          <form class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            @for (field of fields; track field.id) {
              <div class="field">
                <label [for]="field.id">{{ field.label }}</label>
                <div class="pw">
                  <input [id]="field.id" class="input" [type]="showPassword() ? 'text' : 'password'" [formControlName]="field.control" autocomplete="new-password"
                    [attr.aria-invalid]="fieldError(field.control) !== ''" [attr.aria-describedby]="field.id + '-hint'"
                    (keydown)="onKey($event)" (keyup)="onKey($event)" (blur)="capsLock.set(false)" />
                  <button type="button" (click)="showPassword.set(!showPassword())" [attr.aria-pressed]="showPassword()"
                    [attr.aria-label]="showPassword() ? 'Ocultar contraseñas' : 'Mostrar contraseñas'" data-testid="toggle-password">
                    @if (showPassword()) {
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.6 6a14 14 0 0 1-2.5 3M6.6 7.6A14 14 0 0 0 2.4 12C3.5 13.8 7 18 12 18c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
                    } @else {
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.4 12C3.5 10.2 7 6 12 6s8.5 4.2 9.6 6c-1.1 1.8-4.6 6-9.6 6S3.5 13.8 2.4 12z" /><circle cx="12" cy="12" r="3" /></svg>
                    }
                  </button>
                </div>
                @if (field.control === 'password') {
                  <span id="reset-password-hint" class="hint small" data-testid="reset-rules">Mínimo 8 caracteres y debe cumplir la política de seguridad de LOGYCA.</span>
                } @else {
                  <span id="reset-confirm-hint" class="hint small">Escríbela otra vez, igual a la anterior.</span>
                }
                @if (fieldError(field.control); as text) { <span class="field-error" data-testid="reset-field-error">{{ text }}</span> }
              </div>
            }
            @if (capsLock()) { <span class="caps" role="status" data-testid="caps-lock">⇪ Bloq Mayús está activado.</span> }
            <button type="submit" class="btn btn-primary" data-testid="reset-submit" [disabled]="saving()" [attr.aria-busy]="saving()">{{ saving() ? 'Cambiando…' : 'Cambiar contraseña' }}</button>
          </form>
        }

        @case ('done') {
          <div class="alert alert-success" role="status" data-testid="reset-done"><div><strong>Tu contraseña fue cambiada. Ya puedes iniciar sesión.</strong></div></div>
          <p class="muted small" data-testid="reset-corporate">Esta es tu contraseña corporativa de LOGYCA: también es la que usas en otros servicios de LOGYCA.</p>
          <a class="btn btn-primary" routerLink="/login" data-testid="reset-login">Iniciar sesión</a>
        }
      }
    </app-auth-card>
  `,
})
export class ResetPasswordComponent implements OnInit {
  private readonly repository = inject(PasswordResetRepository);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly fields = FIELDS;
  protected readonly phase = signal<'checking' | 'rejected' | 'failed' | 'form' | 'done'>('checking');
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly emailHint = signal('');
  protected readonly saving = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly capsLock = signal(false);
  private code = '';

  protected readonly form = inject(FormBuilder).nonNullable.group(
    { password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]], confirm: ['', [Validators.required]] },
    { validators: matches },
  );

  ngOnInit(): void {
    this.code = new URLSearchParams(this.route.snapshot.fragment ?? '').get('codigo') ?? '';

    // El código sale de la barra de direcciones (no queda en el historial ni se comparte por error).
    this.location.replaceState(this.location.path(false));

    if (!this.code) {
      this.reject('RESET_CODE_INVALID');

      return;
    }

    this.validate();
  }

  /** Comprueba el enlace con el backend; también lo reintenta cuando falló por conexión o servicio. */
  protected validate(): void {
    this.phase.set('checking');
    this.repository.validate(this.code).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (check) => {
        this.emailHint.set(check.emailHint);
        this.phase.set('form');
      },
      error: (failure: unknown) => this.fail(failure, 'failed'),
    });
  }

  protected submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid || this.saving()) return;

    this.saving.set(true);
    this.error.set('');
    this.showPassword.set(false);
    this.repository.confirm(this.code, this.form.getRawValue().password).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.reset();
        this.phase.set('done');
      },
      error: (failure: unknown) => {
        this.saving.set(false);
        this.fail(failure, 'form');
      },
    });
  }

  protected onKey(event: KeyboardEvent): void {
    this.capsLock.set(event.getModifierState?.('CapsLock') ?? false);
  }

  /** Texto del error de un campo ya tocado; vacío si está bien. */
  protected fieldError(name: 'password' | 'confirm'): string {
    const control = this.form.controls[name];

    if (!control.touched && !control.dirty) return '';

    if (name === 'password') {
      if (control.hasError('required')) return 'Ingresa la nueva contraseña.';

      return control.invalid ? 'La contraseña debe tener entre 8 y 128 caracteres.' : '';
    }

    if (control.hasError('required')) return 'Confirma la nueva contraseña.';

    return this.form.hasError('mismatch') ? 'Las contraseñas no coinciden.' : '';
  }

  /** Enlace rechazado -> pantalla para pedir otro; cualquier otro error se muestra donde está la persona (sin perder lo escrito). */
  private fail(failure: unknown, otherwise: 'failed' | 'form'): void {
    const app = toAppError(failure);

    if (LINK_REJECTED.has(app.code)) {
      this.reject(app.code);
    } else if (otherwise === 'form') {
      this.error.set(app.message);
    } else {
      this.message.set(app.message);
      this.phase.set('failed');
    }
  }

  private reject(code: string): void {
    this.form.reset();
    this.message.set(ERROR_MESSAGES[code]);
    this.phase.set('rejected');
  }
}
