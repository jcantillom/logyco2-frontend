import { PeriodRange } from './period';
import { ProviderStatus } from './vehicles';

/** Un proveedor (transportista) de la empresa: un renglón por NIT normalizado y, los que solo tienen nombre, por nombre. */
export interface VehicleProvider {
  /** NIT tal como se registró; `null` si el proveedor solo tiene nombre. */
  readonly taxId: string | null;
  readonly taxIdNormalized: string | null;
  readonly name: string | null;
  readonly vehicles: number;
  readonly activeVehicles: number;
  readonly status: ProviderStatus;
  /** Solo con `includeEmissions`: kg de CO₂ y viajes del inventario de sus vehículos en el periodo; `null` sin pedirlos (nunca 0 inventado). */
  readonly kgCo2: number | null;
  readonly trips: number | null;
}

export interface ProvidersQuery {
  /** `from` y `to` van juntos o ninguno; sin periodo son todos los viajes. */
  readonly period: PeriodRange | null;
  readonly includeEmissions: boolean;
}
