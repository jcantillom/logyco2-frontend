import { Signal } from '@angular/core';
import { BellAlert } from './actions-bell.component';

/**
 * Lo que el menú superior pide a la pantalla de inicio: los avisos accionables de la empresa activa y cuántos hay. Es un puerto: `shared` lo declara y `app.config.ts` lo enlaza con
 * `HomeFacade` (`features`), así `shared` no depende de `features`.
 */
export abstract class ShellActions {
  abstract readonly actions: Signal<readonly BellAlert[]>;
  abstract readonly pending: Signal<number>;
  /** Pide lo que haga falta de la empresa activa (una vez por empresa). */
  abstract load(): void;
}
