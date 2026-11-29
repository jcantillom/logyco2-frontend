import { notificationDto } from '../../../testing/notifications';
import { toNotification } from './notifications.mappers';

describe('notifications.mappers', () => {
  it('reconoce el aviso POSSIBLE_DUPLICATES y conserva el título y el texto que da el servidor', () => {
    const item = toNotification(notificationDto({ kind: 'POSSIBLE_DUPLICATES', title: 'Posibles operaciones repetidas por revisar', body: 'Se encontraron 1 operación que podría estar repetida.', payload: { import_id: 'imp-7', new: 0, changed: 0, possible_duplicates: 1 } }));

    expect(item.kind).toBe('POSSIBLE_DUPLICATES');
    expect(item.title).toBe('Posibles operaciones repetidas por revisar');
    expect(item.payload).toEqual(jasmine.objectContaining({ importId: 'imp-7' }));
  });

  it('los avisos de vehículos siguen igual y un tipo desconocido se trata como cambios de vehículos', () => {
    expect(toNotification(notificationDto({ kind: 'VEHICLES_NEW' })).kind).toBe('VEHICLES_NEW');
    expect(toNotification(notificationDto({ kind: 'VEHICLES_CHANGED' })).kind).toBe('VEHICLES_CHANGED');
    expect(toNotification(notificationDto({ kind: 'OTRO' })).kind).toBe('VEHICLES_CHANGED');
  });

  it('el aviso agrupado SHARED_OPERATIONS conserva el título y el texto del servidor y trae la carga y la cantidad, sin datos de la otra empresa', () => {
    const item = toNotification(notificationDto({ kind: 'SHARED_OPERATIONS', title: 'Posibles viajes compartidos', body: 'Se identificaron 12 posibles viajes compartidos con una empresa vinculada.', payload: { import_id: 'imp-9', possible_shared: 12 } }));

    expect(item.kind).toBe('SHARED_OPERATIONS');
    expect(item.title).toBe('Posibles viajes compartidos');
    expect(item.payload).toEqual({ importId: 'imp-9', importKind: null, possibleShared: 12 });
  });

  it('el payload de vehículos y duplicados sigue igual: carga, nuevos y cambios', () => {
    const item = toNotification(notificationDto({ kind: 'VEHICLES_NEW', payload: { import_id: 'imp-1', new: 2, changed: 0 } }));

    expect(item.payload).toEqual({ importId: 'imp-1', importKind: null, new: 2, changed: 0 });
  });

  it('el aviso de un viaje retenido registrado a mano trae import_kind MANUAL; sin él, es null', () => {
    const manual = toNotification(notificationDto({ kind: 'POSSIBLE_DUPLICATES', payload: { import_id: 'imp-m', new: 0, changed: 0, possible_duplicates: 1, import_kind: 'MANUAL' } }));
    const file = toNotification(notificationDto({ kind: 'POSSIBLE_DUPLICATES', payload: { import_id: 'imp-f', new: 0, changed: 0, possible_duplicates: 1 } }));

    expect(manual.payload).toEqual(jasmine.objectContaining({ importKind: 'MANUAL' }));
    expect(file.payload).toEqual(jasmine.objectContaining({ importKind: null }));
  });

  it('EFFICIENCY_ESTIMATED: el payload trae los viajes estimados y los pendientes (0 si faltan) y no se confunde con un aviso de vehículos', () => {
    const item = toNotification(notificationDto({ kind: 'EFFICIENCY_ESTIMATED', title: 'Viajes calculados con rendimiento estimado', payload: { import_id: 'imp-1', estimated_trips: 30, pending_trips: 4 } }));
    const bare = toNotification(notificationDto({ kind: 'EFFICIENCY_ESTIMATED', payload: { import_id: 'imp-1' } }));

    expect(item.kind).toBe('EFFICIENCY_ESTIMATED');
    expect(item.title).toBe('Viajes calculados con rendimiento estimado');
    expect(item.payload).toEqual({ importId: 'imp-1', importKind: null, estimatedTrips: 30, pendingTrips: 4 });
    expect(bare.payload).toEqual({ importId: 'imp-1', importKind: null, estimatedTrips: 0, pendingTrips: 0 });
  });

  it('PENDING_TRIPS: el payload trae los pendientes, los días y la vista; no trae carga y no se confunde con un aviso de vehículos', () => {
    const item = toNotification(notificationDto({ kind: 'PENDING_TRIPS', title: 'Viajes por completar', body: 'Tiene 12 viajes pendientes desde hace más de 3 días.', payload: { pending_trips: 12, days: 3, view: 'pending' } }));
    const bare = toNotification(notificationDto({ kind: 'PENDING_TRIPS', payload: {} }));

    expect(item.kind).toBe('PENDING_TRIPS');
    expect(item.title).toBe('Viajes por completar');
    expect(item.body).toBe('Tiene 12 viajes pendientes desde hace más de 3 días.');
    expect(item.payload).toEqual({ pendingTrips: 12, days: 3, view: 'pending' });
    expect(bare.payload).toEqual({ pendingTrips: 0, days: 0, view: 'pending' });
  });
});
