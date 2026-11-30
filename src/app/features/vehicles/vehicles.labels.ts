import { ProviderStatus, VehicleOwnership, VehicleSource, VehicleStatus } from '../../domain/models/vehicles';
import { Label } from '../../shared/ui/labels';

export const STATUS_LABELS: Readonly<Record<VehicleStatus, Label>> = {
  ACTIVE: { text: 'Activo', tone: 'success' },
  INACTIVE: { text: 'Inactivo', tone: 'neutral' },
};

/** `UNKNOWN` se muestra «Sin declarar»: la propiedad nunca se infiere, solo se declara. */
export const OWNERSHIP_LABELS: Readonly<Record<VehicleOwnership, string>> = {
  UNKNOWN: 'Sin declarar',
  OWN: 'Propio',
  CONTRACTED: 'Contratado',
  THIRD_PARTY: 'De terceros',
  SUBCONTRACTED: 'Subcontratado',
};

/** Propiedades de transportista: las únicas que admiten proveedor (con propia o sin declarar el servidor lo rechaza). */
export const PROVIDER_OWNERSHIPS: readonly VehicleOwnership[] = ['CONTRACTED', 'THIRD_PARTY', 'SUBCONTRACTED'];
export const allowsProvider = (ownership: VehicleOwnership | string): boolean => PROVIDER_OWNERSHIPS.includes(ownership as VehicleOwnership);

/** Estado del proveedor: rótulo corto (chip) y frase completa. De una empresa no vinculada solo se dice el estado, nunca quién es. */
export const PROVIDER_STATUS_LABELS: Readonly<Record<ProviderStatus, Label>> = {
  REGISTERED_LINKED: { text: 'Vinculado', tone: 'success' },
  REGISTERED_NOT_LINKED: { text: 'En LoGyCO₂, sin vincular', tone: 'warning' },
  EXTERNAL_COUNTERPART: { text: 'Contraparte externa', tone: 'info' },
  UNKNOWN_PROVIDER: { text: 'No está en LoGyCO₂', tone: 'neutral' },
};

export const PROVIDER_STATUS_TEXTS: Readonly<Record<ProviderStatus, string>> = {
  REGISTERED_LINKED: 'Este proveedor está vinculado a tu empresa en LoGyCO₂.',
  REGISTERED_NOT_LINKED: 'Este proveedor está en LoGyCO₂. Puedes vincularlo para conciliar viajes.',
  EXTERNAL_COUNTERPART: 'Está registrado como contraparte externa de tu empresa.',
  UNKNOWN_PROVIDER: 'Este proveedor no está en LoGyCO₂.',
};

export const SOURCE_LABELS: Readonly<Record<VehicleSource, string>> = {
  MANUAL: 'Registro manual',
  IMPORT: 'Excel',
};

/** Tipos de combustible del inventario (vocabulario cerrado del servidor). */
export const FUEL_LABELS: Readonly<Record<string, string>> = {
  DIESEL: 'Diésel',
  GASOLINE: 'Gasolina',
  NATURAL_GAS: 'Gas natural',
  ELECTRIC: 'Eléctrico',
  HYBRID: 'Híbrido',
  OTHER: 'Otro',
};

/** Opciones de los selectores de combustible, en el orden del vocabulario. */
export const FUEL_OPTIONS: readonly { readonly value: string; readonly label: string }[] = Object.entries(FUEL_LABELS).map(([value, label]) => ({ value, label }));

/** Un valor fuera del vocabulario (el servidor guarda texto libre de hasta 80 caracteres) se muestra tal cual. */
export const fuelLabel = (code: string | null): string => (code === null ? '—' : (FUEL_LABELS[code] ?? code));

/** Eventos del historial; uno que el servidor agregue después se rotula de forma genérica. */
const EVENT_LABELS: Readonly<Record<string, string>> = {
  CREATED: 'Registro manual',
  UPDATED: 'Edición manual',
  IMPORTED: 'Registrado desde Excel',
  IMPORT_UPDATED: 'Actualizado desde Excel',
};

const FIELD_LABELS: Readonly<Record<string, string>> = {
  configuration_code: 'Configuración',
  vehicle_type: 'Tipo',
  fuel_type: 'Combustible',
  model_year: 'Modelo',
  technology: 'Tecnología',
  capacity_tons: 'Capacidad (t)',
  ownership: 'Propiedad',
  provider_tax_id: 'NIT del proveedor',
  provider_name: 'Proveedor',
  status: 'Estado',
};

export const eventLabel = (event: string): string => EVENT_LABELS[event] ?? 'Cambio registrado';
export const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? field;

/** Valor de un campo del historial: la propiedad y el estado se traducen; el resto se muestra tal cual. */
export function changeValue(field: string, value: string | null): string {
  if (value === null) return '—';
  if (field === 'fuel_type') return fuelLabel(value);
  if (field === 'ownership') return OWNERSHIP_LABELS[value as VehicleOwnership] ?? value;
  if (field === 'status') return STATUS_LABELS[value as VehicleStatus]?.text ?? value;

  return value;
}
