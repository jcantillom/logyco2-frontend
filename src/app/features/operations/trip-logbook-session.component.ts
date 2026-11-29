import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SESSION_LIMIT, SessionTrip } from './trip-logbook.facade';
import { QUALITY_TONE, co2Display, shortDay } from './trip-logbook.view';

/**
 * «Registrados en esta sesión»: los últimos viajes guardados desde esta pantalla, el más nuevo arriba. Región de alto fijo (cinco filas): crece el contenido, no la página.
 * Presentacional: «Anular» solo avisa; la confirmación vive en el flujo de anulación existente.
 */
@Component({
  selector: 'app-trip-logbook-session',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { --row: 26px; display: block; min-width: 0; }
      section { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 4px; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      h2 { margin: 0; font-size: 0.78rem; font-weight: 750; letter-spacing: 0.04em; text-transform: uppercase; color: var(--c-mu); }
      .body { min-height: calc(var(--slots) * var(--row)); }
      ol { display: grid; grid-auto-rows: var(--row); margin: 0; padding: 0; list-style: none; }
      li { display: grid; grid-template-columns: 4.6rem minmax(0, 1fr) auto auto auto; align-items: center; gap: 8px; min-width: 0; font-size: 0.8rem; color: var(--c-head); border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); }
      li.void { color: var(--c-mu); text-decoration: line-through; }
      .id { font-weight: 700; font-variant-numeric: tabular-nums; }
      .route { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .kg { text-align: right; font-variant-numeric: tabular-nums; font-weight: 650; }
      .q { padding: 0 7px; border-radius: 999px; font-size: 0.68rem; font-weight: 700; white-space: nowrap; }
      .q.ok { background: var(--c-success-bg); color: var(--c-success); }
      .q.info { background: var(--c-info-bg); color: var(--c-info); }
      .q.warn { background: var(--c-warning-bg); color: var(--c-warning); }
      .q.muted { background: var(--c-s3); color: var(--c-text2); }
      .acts { display: inline-flex; gap: 10px; }
      .link { padding: 0; border: 0; background: none; font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; }
      .empty { margin: 0; padding-top: 4px; font-size: 0.82rem; color: var(--c-mu); }
      @media (max-height: 760px) { :host { --row: 24px; } li { font-size: 0.76rem; } }
      @media (max-height: 700px) { :host { --row: 20px; } section { padding-block: 6px; } }
    `,
  ],
  template: `
    <section aria-labelledby="lb-session-title" data-testid="logbook-session">
      <h2 id="lb-session-title">Registrados en esta sesión</h2>
      <div class="body" [style.--slots]="limit">
      <ol aria-label="Viajes registrados en esta sesión">
        @for (t of rows(); track t.id) {
          <li [class.void]="t.voided" data-testid="session-row">
            <span class="id">{{ t.tripId ?? 'Viaje' }}</span>
            <span class="route" [attr.title]="routeOf(t)">{{ t.plate }} · {{ routeOf(t) }} · {{ day(t) }}</span>
            <span class="kg">{{ kg(t) }}</span>
            <span [class]="'q ' + tone(t)" data-testid="session-quality">{{ t.voided ? 'Anulado' : (t.quality?.level ?? 'Por completar') }}</span>
            <span class="acts">
              <a class="link" routerLink="/operaciones" [queryParams]="{ trip: t.id }" [attr.aria-label]="'Ver el viaje ' + (t.tripId ?? '')" data-testid="session-view">Ver</a>
              @if (!t.voided && t.detail.voidable) { <button type="button" class="link" [attr.aria-label]="'Editar el viaje ' + (t.tripId ?? '')" data-testid="session-edit" (click)="editRequested.emit(t)">Editar</button> }
              @if (!t.voided && t.detail.voidable) { <button type="button" class="link" [attr.aria-label]="'Anular el viaje ' + (t.tripId ?? '')" data-testid="session-void" (click)="voidRequested.emit(t)">Anular</button> }
            </span>
          </li>
        }
      </ol>
      @if (trips().length === 0) { <p class="empty" data-testid="session-empty">Los viajes que guardes aparecerán aquí.</p> }
      </div>
    </section>
  `,
})
export class TripLogbookSessionComponent {
  readonly trips = input<readonly SessionTrip[]>([]);
  readonly voidRequested = output<SessionTrip>();
  readonly editRequested = output<SessionTrip>();

  protected readonly limit = SESSION_LIMIT;
  protected readonly rows = computed(() => this.trips().slice(0, SESSION_LIMIT));

  protected routeOf(t: SessionTrip): string {
    return [t.origin, t.destination].filter(Boolean).join(' → ');
  }

  protected day(t: SessionTrip): string {
    return shortDay(t.tripDate);
  }

  protected kg(t: SessionTrip): string {
    return t.status === 'CALCULATED' && !t.voided ? (co2Display(t.kgCo2)?.kg ?? '—') + ' kg' : '—';
  }

  protected tone(t: SessionTrip): string {
    return t.voided || !t.quality ? 'muted' : QUALITY_TONE[t.quality.code];
  }
}
