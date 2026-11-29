import { DestroyRef, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { LogbookDraft, clearDraft, draftHasContent, draftKey, readDraft, writeDraft } from './trip-logbook.draft';

const DRAFT_DEBOUNCE_MS = 400;

/** Lo que el borrador necesita de fuera. */
export interface LogbookDraftsSources {
  /** Lo escrito en el formulario, ya en forma de borrador. */
  readonly draft: Signal<LogbookDraft>;
  readonly organizationId: () => string | null;
  readonly userId: () => string | null;
  /** Mientras se corrige un viaje no se guarda borrador: el de un viaje nuevo se conserva intacto. */
  readonly suspended: () => boolean;
}

/**
 * Borrador local por persona y empresa: se guarda mientras se escribe (400 ms tras el último cambio), nunca se envía solo y se borra al guardar. Solo toca `localStorage`
 * (`trip-logbook.draft.ts`); aplicar el borrador al formulario es de quien lo pide.
 */
export class LogbookDrafts {
  /** Hay un borrador guardado en este navegador. */
  readonly saved = signal(false);

  private serial = 0;

  constructor(
    private readonly sources: LogbookDraftsSources,
    destroyRef: DestroyRef,
  ) {
    toObservable(sources.draft)
      .pipe(debounceTime(DRAFT_DEBOUNCE_MS), takeUntilDestroyed(destroyRef))
      .subscribe((draft) => this.persist(draft));
  }

  hasContent(): boolean {
    return draftHasContent(this.sources.draft());
  }

  /** El borrador guardado de esta persona y empresa; `null` si no hay. Quien lo aplica llama a `markRestored()`. */
  read(): LogbookDraft | null {
    const key = this.storageKey();

    return key ? readDraft(key) : null;
  }

  markRestored(): void {
    this.saved.set(true);
  }

  /** Borra lo guardado y descarta cualquier escritura pendiente. */
  remove(): void {
    const key = this.storageKey();

    this.serial++;

    if (key) clearDraft(key);

    this.saved.set(false);
  }

  private storageKey(): string | null {
    const [organizationId, userId] = [this.sources.organizationId(), this.sources.userId()];

    return organizationId && userId ? draftKey(organizationId, userId) : null;
  }

  private persist(draft: LogbookDraft): void {
    const key = this.storageKey();
    const serial = ++this.serial;

    if (!key || this.sources.suspended()) return;

    if (!draftHasContent(draft)) {
      clearDraft(key);
      this.saved.set(false);

      return;
    }

    // El borrador cambió después de pedir esta escritura: lo más nuevo manda.
    if (serial === this.serial) this.saved.set(writeDraft(key, draft));
  }
}
