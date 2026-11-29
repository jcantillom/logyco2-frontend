import { InjectionToken } from '@angular/core';

/** El menú de la empresa pliega solo sus categorías cuando no cabe en el alto de la ventana. Las pruebas de visibilidad lo apagan (su ventana es diminuta). */
export const NAV_AUTO_FIT = new InjectionToken<boolean>('NAV_AUTO_FIT', { providedIn: 'root', factory: () => true });
