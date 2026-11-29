import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ToastService } from '../../core/notifications/toast.service';
import { AccessPolicy } from '../../core/auth/access-policy';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { CappedCount, PendingTemplateScope } from '../../domain/models/operations';
import { OperationsRepository } from '../../domain/repositories/operations.repositories';
import { saveFile } from '../imports/save-file';
import { OperationsFacade } from './operations.facade';

/** Mensajes propios de esta descarga: el catálogo común habla de los reportes en segundo plano. */
const TOO_LARGE = 'Son demasiados viajes para una sola descarga. Filtra por carga, motivo o periodo.';
const BUSY = 'Hay otra descarga en curso. Inténtalo de nuevo en unos segundos.';
export const PENDING_DOWNLOAD_DONE = 'Descarga lista. Completa lo que falta en Excel y vuelve a subirlo en Cargar información.';

/**
 * «Descargar para corregir» de la pestaña «Por completar»: baja los viajes pendientes en el formato de la plantilla de carga para completarlos en Excel y volver a subirlos.
 *
 * - Solo se envían los criterios que el servidor admite aquí: la carga elegida y el periodo (los demás filtros de la pantalla no aplican).
 * - Una descarga a la vez; salir de la pantalla o cambiar de empresa la cancela y el archivo no se guarda en silencio después.
 * - El servidor entrega siempre un libro válido; sin pendientes trae un mensaje en la hoja «Inicio», así que solo se deshabilita cuando la pantalla ya sabe que no hay ninguno.
 */
@Injectable({ providedIn: 'root' })
export class PendingTemplateFacade {
  private readonly repository = inject(OperationsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly operations = inject(OperationsFacade);
  private readonly access = inject(AccessPolicy);
  private readonly toast = inject(ToastService);
  private readonly registry = inject(ContextResetRegistry);
  private readonly document = inject(DOCUMENT);

  readonly downloading = signal(false);
  readonly error = signal<AppError | null>(null);
  /** La última descarga terminó bien: se muestra el siguiente paso hasta que cambie el alcance o se vuelva a descargar. */
  readonly done = signal(false);

  /** El permiso del listado alcanza: quien ve los viajes puede bajar los pendientes. */
  readonly canDownload = computed(() => this.access.can('indicators:read'));
  /** Subir el archivo corregido exige permiso de carga: sin él no se ofrece el enlace. */
  readonly canUpload = computed(() => this.access.can('imports:create'));
  /** Lo que acota la descarga: carga y periodo vigentes (los filtros de combustible, estado, duplicados y búsqueda no existen para este archivo). */
  readonly scope = computed<PendingTemplateScope>(() => {
    const { importFileId, from, to } = this.operations.filter();

    return { importFileId, from, to };
  });
  /** Cuántos pendientes hay en ese alcance, solo si la pantalla lo sabe con certeza (con otros filtros activos el conteo de la pestaña no coincide con el archivo). */
  readonly pendingCount = computed<CappedCount | null>(() => {
    const { status, fuel, dedup, query } = this.operations.filter();

    return status || fuel || dedup || query ? null : (this.operations.summary.data()?.pending ?? null);
  });
  readonly empty = computed(() => {
    const count = this.pendingCount();

    return !!count && count.value === 0 && !count.capped;
  });

  private request: Subscription | null = null;
  private epoch = 0;

  constructor() {
    this.registry.track({ reset: () => this.reset() });
  }

  download(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || this.downloading() || this.empty() || !this.canDownload()) return;

    const epoch = this.epoch;

    this.downloading.set(true);
    this.error.set(null);
    this.done.set(false);
    this.request = this.repository.exportPendingTemplate(organizationId, this.scope()).subscribe({
      next: (file) => {
        if (epoch !== this.epoch) return;

        saveFile(this.document, file.blob, file.fileName);
        this.downloading.set(false);
        this.done.set(true);
        this.toast.success(PENDING_DOWNLOAD_DONE);
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        this.downloading.set(false);
        this.error.set(describe(toAppError(error)));
      },
    });
  }

  /** Al salir de la pantalla: la descarga en curso se cancela y se limpia el aviso. */
  stop(): void {
    this.epoch++;
    this.request?.unsubscribe();
    this.request = null;
    this.downloading.set(false);
    this.error.set(null);
    this.done.set(false);
  }

  private reset(): void {
    this.stop();
  }
}

/** Mismo error con el texto propio de esta descarga cuando el código lo pide; el resto conserva el mensaje del catálogo (403 y 404 incluidos). */
function describe(error: AppError): AppError {
  const message = error.code === 'EXPORT_TOO_LARGE' ? TOO_LARGE : error.code === 'EXPORT_BUSY' ? BUSY : null;

  return message ? new AppError(error.kind, error.code, error.status, message, error.requestId, error.details, error.retryAfterSeconds, error.data) : error;
}
