import { signal } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ManualOptions, ManualTemplate, ManualVehicle } from '../../domain/models/manual-trips';
import { fuelOf } from './registration.view';
import { Chosen } from './trip-logbook.form';

export type TemplateStatus = 'idle' | 'loading' | 'error';

/** Lo que el formulario recibe de «Duplicar» o «Viaje de regreso»: lo copiado y, aparte, lo que hay que elegir de nuevo. Nunca fecha ni valores de energía. */
export interface TemplateValues {
  readonly vehicle: ManualVehicle | null;
  readonly origin: Chosen | null;
  readonly destination: Chosen | null;
  readonly consumptionUnit: string | null;
  readonly efficiencyUnit: string | null;
  /** «Copiado del viaje M-000123» o «Viaje de regreso de M-000123». */
  readonly banner: string;
  /** Lo que no se pudo copiar (vehículo que ya no está registrado, lugar sin municipio); `null` si todo se copió. */
  readonly notice: string | null;
}

/** Sus llaves de placa para comparar sin espacios, guiones ni mayúsculas. */
export const plateKey = (plate: string): string => plate.replace(/[\s-]/g, '').toUpperCase();

/** Lo que el servidor armó del viaje original, listo para el formulario: lo que falta se avisa y las unidades solo se ofrecen si el combustible actual las admite. */
export function templateValues(template: ManualTemplate, vehicle: ManualVehicle | null, options: ManualOptions | null): TemplateValues {
  const missing: string[] = [];
  const chosen = (place: ManualTemplate['origin'], label: string): Chosen | null => {
    if (place.code && place.label) return { code: place.code, label: place.label };

    missing.push(`${label} del viaje original no tiene municipio: elígelo de nuevo.`);

    return null;
  };

  if (!vehicle && template.plate) missing.push(`El vehículo ${template.plate} ya no está registrado.`);

  const origin = chosen(template.origin, 'El origen');
  const destination = chosen(template.destination, 'El destino');
  const fuel = fuelOf(options, vehicle?.fuelType ?? null);

  return {
    vehicle,
    origin,
    destination,
    consumptionUnit: template.consumptionUnit && fuel?.consumptionUnits.some((unit) => unit.value === template.consumptionUnit) ? template.consumptionUnit : null,
    efficiencyUnit: template.efficiencyUnit && fuel?.efficiencyUnits.some((unit) => unit.value === template.efficiencyUnit) ? template.efficiencyUnit : null,
    banner: `${template.mode === 'return' ? 'Viaje de regreso de' : 'Copiado del viaje'} ${template.sourceTripRef ?? 'otro viaje'}`,
    notice: missing.length > 0 ? missing.join(' ') : null,
  };
}

/** El estado de «Duplicar» / «Viaje de regreso»: si se está pidiendo la estructura del viaje original, si falló y de dónde viene lo copiado. */
export class LogbookTemplate {
  readonly status = signal<TemplateStatus>('idle');
  readonly error = signal<AppError | null>(null);
  /** De dónde viene lo copiado; `null` fuera de «Duplicar» y «Viaje de regreso». */
  readonly banner = signal<string | null>(null);

  begin(): void {
    this.banner.set(null);
    this.error.set(null);
    this.status.set('loading');
  }

  loaded(banner: string): void {
    this.banner.set(banner);
    this.status.set('idle');
  }

  fail(error: AppError): void {
    this.status.set('error');
    this.error.set(error);
  }

  clear(): void {
    this.status.set('idle');
    this.error.set(null);
    this.banner.set(null);
  }
}
