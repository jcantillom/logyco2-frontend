import { signal } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ReplaceOutcome } from '../../domain/models/manual-trips';
import { TripDetail } from '../../domain/models/operations';
import { Chosen } from './trip-logbook.form';
import { correctionErrorText } from './registration.view';
import { todayIso } from './trip-logbook.view';

export type CorrectionStatus = 'idle' | 'loading' | 'ready' | 'error';

/** El viaje manual que se está corrigiendo: al guardar, el servidor lo reemplaza por el corregido. */
export interface CorrectionTarget {
  readonly id: string;
  readonly tripRef: string | null;
  /** Versión del viaje al abrirlo: el servidor rechaza guardar si alguien más lo cambió. */
  readonly version: number;
}

/** Lo que el formulario recibe de un viaje que se corrige. */
export interface CorrectionValues {
  readonly date: string;
  readonly origin: Chosen | null;
  readonly destination: Chosen | null;
  readonly cargo: string;
  readonly distance: string;
  readonly consumption: string;
  readonly consumptionUnit: string;
  readonly efficiency: string;
  readonly efficiencyUnit: string;
  readonly plate: string;
}

/** Por qué este viaje no se puede corregir (no es manual o el servidor ya no deja anularlo); `null` si se puede. */
export function correctionRefusal(detail: TripDetail): AppError | null {
  const text =
    detail.source !== 'MANUAL' ? correctionErrorText(new AppError('conflict', 'TRIP_NOT_MANUAL', 409, '')) : !detail.voidable ? (detail.voidBlockedReason ?? 'Este viaje ya no se puede corregir.') : null;

  return text ? new AppError('conflict', 'TRIP_NOT_EDITABLE', 409, text) : null;
}

/** Los datos del viaje original tal como entran al formulario (números a texto, vacío si el servidor no los tiene). */
export function correctionValues(detail: TripDetail): CorrectionValues {
  const place = (value: TripDetail['origin']): Chosen | null => (value.code ? { code: value.code, label: value.label ?? value.code } : null);
  const declared = detail.declared;

  return {
    date: detail.tripDate ?? todayIso(),
    origin: place(detail.origin),
    destination: place(detail.destination),
    cargo: detail.cargoTon === null ? '' : String(detail.cargoTon),
    distance: declared?.distanceKm == null ? '' : String(declared.distanceKm),
    consumption: declared?.consumption.quantity == null ? '' : String(declared.consumption.quantity),
    consumptionUnit: declared?.consumption.unit ?? '',
    efficiency: declared?.efficiency.quantity == null ? '' : String(declared.efficiency.quantity),
    efficiencyUnit: declared?.efficiency.unit ?? '',
    plate: detail.plate ?? '',
  };
}

/** El estado del modo «Corregir viaje»: qué viaje, si está cargando o falló, si quedó desactualizado y cuál fue la última corrección guardada. */
export class LogbookCorrection {
  /** El viaje que se corrige (modo «Corregir viaje»); `null` = registro normal. */
  readonly target = signal<CorrectionTarget | null>(null);
  readonly status = signal<CorrectionStatus>('idle');
  readonly error = signal<AppError | null>(null);
  /** El servidor dijo que el viaje cambió o ya no está vigente: hay que volver a cargarlo antes de guardar. */
  readonly stale = signal(false);
  /** La última corrección guardada («antes X kg → ahora Y kg»). */
  readonly last = signal<ReplaceOutcome | null>(null);

  /** Empieza a cargar el viaje que se corrige. */
  begin(): void {
    this.target.set(null);
    this.stale.set(false);
    this.error.set(null);
    this.status.set('loading');
    this.last.set(null);
  }

  open(target: CorrectionTarget): void {
    this.target.set(target);
    this.status.set('ready');
  }

  fail(error: AppError): void {
    this.status.set('error');
    this.error.set(error);
  }

  /** Vuelve al registro normal. */
  end(): void {
    this.target.set(null);
    this.status.set('idle');
    this.error.set(null);
    this.stale.set(false);
  }
}
