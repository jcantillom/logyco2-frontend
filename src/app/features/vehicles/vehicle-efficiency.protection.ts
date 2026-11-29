import { FieldIssue } from '../../core/errors/app-error';
import { MeasuredProtection } from '../../domain/models/vehicle-efficiency';

/** Los `details` de un 409 `MEASURED_PROTECTED` (todos de tipo `measured_protected`): cada dato viaja como texto en `message`. Lo que no llega queda en `null`. */
export function toMeasuredProtection(details: readonly FieldIssue[]): MeasuredProtection {
  const of = (name: string): string | null => details.find((detail) => detail.type === 'measured_protected' && detail.field.split('.').slice(-2).join('.') === name)?.message ?? null;

  return { protectedRows: of('protected_rows') ?? details.find((d) => d.field.endsWith('protected_rows'))?.message ?? null, currentId: of('current_measured.id'), value: of('current_measured.value'), unit: of('current_measured.unit'), measuredOn: of('current_measured.measured_on') };
}
