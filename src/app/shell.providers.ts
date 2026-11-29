import { Provider } from '@angular/core';
import { HomeFacade } from './features/dashboard/home.facade';
import { ShellActions } from './shared/layouts/shell-actions';

/** Enlaza los puertos que `shared` declara para el menú superior con quien los cumple en `features` (el único lugar donde se hace, junto con `infrastructure/providers.ts`). */
export function provideShellPorts(): Provider[] {
  return [{ provide: ShellActions, useExisting: HomeFacade }];
}
