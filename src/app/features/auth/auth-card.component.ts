import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LogoComponent } from '../../shared/ui/logo.component';

/**
 * Marco de las pantallas públicas de recuperación de contraseña: mismo fondo, tarjeta y logo que el panel de acceso del login,
 * sin su panel de marca animado (aquí la persona está resolviendo un problema y no hace falta distraerla). Solo presenta.
 */
@Component({
  selector: 'app-auth-card',
  imports: [LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .frame { min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: clamp(20px, 4vw, 48px) 16px; background-color: var(--c-bg);
        background-image: radial-gradient(circle at 1px 1px, rgb(81 83 74 / 16%) 1.2px, transparent 0); background-size: 26px 26px; }
      .panel { width: min(460px, 100%); display: flex; flex-direction: column; gap: 18px; padding: clamp(22px, 3.2vw, 38px); border-radius: 22px; border: 1px solid var(--c-bd); background: var(--c-sf);
        box-shadow: 0 0 0 5px rgb(0 179 152 / 10%), 0 30px 60px -28px rgb(81 83 74 / 50%); }
      h1 { font-size: clamp(1.4rem, 2.2vw, 1.8rem); letter-spacing: -0.02em; margin: 0; }
    `,
  ],
  template: `
    <main class="frame">
      <section class="panel" aria-labelledby="auth-card-title">
        <app-logo variant="horizontal" theme="light" [size]="48" />
        <h1 id="auth-card-title">{{ heading() }}</h1>
        <ng-content />
      </section>
    </main>
  `,
})
export class AuthCardComponent {
  readonly heading = input.required<string>();
}
