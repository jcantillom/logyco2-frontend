import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { HttpRequest } from '@angular/common/http';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SessionExpiryHandler } from '../auth/session-expiry.handler';
import { SessionRefreshService } from '../auth/session-refresh.service';
import { SessionStore } from '../auth/session.store';
import { AppError } from '../errors/app-error';
import { toAppError } from '../errors/http-error-mapper';
import { OrganizationContext } from '../org/organization-context';

const ORGANIZATION_PATH = /\/organizations\/([0-9a-fA-F-]{36})(?:[/?]|$)/;
const ACCESS_LOST_CODES: ReadonlySet<string> = new Set([
  'ORGANIZATION_ACCESS_DENIED',
  'ORGANIZATION_INACTIVE',
]);

/** Las rutas de autenticación nunca reintentan con una renovación (un 401 ahí tiene su propio significado). */
const AUTH_PATH = /\/auth\//;
const REFRESH_PATH = '/auth/refresh';

/**
 * Punto único de interpretación de errores HTTP:
 * - convierte toda falla en `AppError` (mensaje del catálogo central);
 * - 401 con sesión renovable → una renovación (compartida entre peticiones simultáneas) y UN reintento de la petición;
 *   si la renovación no es posible (401) cierra la sesión; si falla el proveedor (transitorio) la sesión sigue;
 * - 401 con sesión activa no renovable → cierra la sesión local (sesión caducada);
 * - 403 por acceso/estado de la empresa → marca el acceso como perdido.
 * El 403 y el 404 nunca se reinterpretan: el backend manda.
 */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  // inject() solo es válido de forma síncrona: se resuelve antes del callback asíncrono.
  const expiry = inject(SessionExpiryHandler);
  const context = inject(OrganizationContext);
  const session = inject(SessionStore);
  const refresher = inject(SessionRefreshService);

  const retryAfterRefresh = (failed: HttpRequest<unknown>, original: AppError) =>
    from(refresher.refresh()).pipe(
      switchMap((outcome) => {
        if (outcome === 'ok') {
          return next(failed).pipe(
            catchError((retryError: unknown) => {
              const retried = toAppError(retryError);
              if (retried.status === 401) refresher.expireSession();
              return throwError(() => retried);
            }),
          );
        }
        // `invalid`: no hay forma de renovar (hay que iniciar sesión). `transient`: el proveedor falló, la sesión sigue.
        if (outcome === 'invalid') refresher.expireSession();
        return throwError(() => original);
      }),
    );

  return next(request).pipe(
    catchError((error: unknown) => {
      const appError = toAppError(error);

      if (appError.status === 401 && session.refreshable() && !AUTH_PATH.test(request.url)) {
        return retryAfterRefresh(request, appError);
      }

      if (appError.status === 401) {
        // El 401 de la propia renovación lo interpreta quien la pidió (`invalid` cierra la sesión; ahí no se decide).
        if (!request.url.endsWith(REFRESH_PATH)) expiry.handle();
      } else if (appError.status === 403 && ACCESS_LOST_CODES.has(appError.code)) {
        const organizationId = ORGANIZATION_PATH.exec(request.url)?.[1];
        if (organizationId) context.markAccessLost(organizationId);
      }

      return throwError(() => appError);
    }),
  );
};
