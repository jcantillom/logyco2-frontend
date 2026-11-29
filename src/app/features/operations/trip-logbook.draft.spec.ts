import { LogbookDraft, clearDraft, draftHasContent, draftKey, readDraft, writeDraft } from './trip-logbook.draft';

const DRAFT: LogbookDraft = { version: 1, date: '2026-11-28', plate: 'ABC123', origin: { code: '76892', label: 'Yumbo' }, destination: null, cargo: '', consumption: '', consumptionUnit: '', fuel: '', distance: '', distanceSource: 'USER' };

describe('trip-logbook.draft', () => {
  const key = draftKey('org-1', 'user-1');

  afterEach(() => localStorage.removeItem(key));

  it('la clave es por empresa y por persona', () => {
    expect(draftKey('org-1', 'user-1')).not.toBe(draftKey('org-2', 'user-1'));
    expect(draftKey('org-1', 'user-1')).not.toBe(draftKey('org-1', 'user-2'));
  });

  it('guarda, lee y borra', () => {
    expect(writeDraft(key, DRAFT)).toBeTrue();
    expect(readDraft(key)).toEqual(DRAFT);
    clearDraft(key);
    expect(readDraft(key)).toBeNull();
  });

  it('un contenido dañado o de otra versión es «no hay borrador»', () => {
    localStorage.setItem(key, '{no es json');
    expect(readDraft(key)).toBeNull();
    localStorage.setItem(key, JSON.stringify({ ...DRAFT, version: 2 }));
    expect(readDraft(key)).toBeNull();
    localStorage.setItem(key, JSON.stringify({ ...DRAFT, origin: { code: 5 } }));
    expect(readDraft(key)).toBeNull();
  });

  it('sin almacenamiento (acceso o escritura que lanzan) todo funciona sin recordar', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
    spyOn(Storage.prototype, 'setItem').and.throwError('lleno');
    spyOn(Storage.prototype, 'removeItem').and.throwError('bloqueado');

    expect(readDraft(key)).toBeNull();
    expect(writeDraft(key, DRAFT)).toBeFalse();
    expect(() => clearDraft(key)).not.toThrow();
    (Storage.prototype.removeItem as jasmine.Spy).and.callThrough();
  });

  it('el vehículo y la fecha solos no son un borrador', () => {
    expect(draftHasContent({ ...DRAFT, origin: null })).toBeFalse();
    expect(draftHasContent(DRAFT)).toBeTrue();
    expect(draftHasContent({ ...DRAFT, origin: null, cargo: '10' })).toBeTrue();
  });
});
