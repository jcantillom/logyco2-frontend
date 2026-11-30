import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Initiative, InitiativeStatus, LeverCategory } from '../../domain/models/reduction';
import { FrameTier } from './reduction.view';
import { scopeText } from './reduction-initiative-form.model';
import {
  CARD_PX,
  CATEGORY_ICON,
  EVIDENCE_TEXT,
  INITIATIVE_STATUS_TEXT,
  datesText,
  expectedKg,
  forwardStatus,
  isUnacceptedDeclared,
  shareOfBaseline,
  shareText,
  tonnesText,
} from './reduction-initiatives.view';

/**
 * Ficha de una iniciativa en el tablero: nombre, palanca, reducción esperada (con su evidencia: de tus datos, supuesto tuyo o declarado), responsable y fechas.
 * El estado cambia con un botón (no solo arrastrando): «Mover a …» avanza al siguiente paso permitido. Presentacional.
 */
@Component({
  selector: 'app-initiative-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      article { box-sizing: border-box; display: flex; flex-direction: column; gap: 3px; height: var(--card-h); padding: 8px 10px; overflow: hidden; border: 1.5px solid color-mix(in srgb, var(--accent, var(--c-gray-400)) 60%, var(--c-bd)); border-radius: 10px; background: color-mix(in srgb, var(--accent, var(--c-gray-400)) 6%, var(--c-sf)); box-shadow: 0 2px 8px color-mix(in srgb, var(--c-head) 8%, transparent); transition: box-shadow 0.15s, transform 0.15s; }
      article > * { flex: none; }
      article.compact { gap: 2px; padding: 6px 10px; }
      article:hover { box-shadow: 0 6px 16px color-mix(in srgb, var(--c-head) 14%, transparent); }
      .open { all: unset; box-sizing: border-box; display: -webkit-box; max-width: 100%; overflow: hidden; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: var(--title-lines, 2); line-clamp: var(--title-lines, 2); font-size: 0.88rem; line-height: 1.25; font-weight: 700; color: var(--c-head); cursor: pointer; }
      .open:hover { color: var(--c-accent); }
      .open:focus-visible, .move:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .lever { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 0.78rem; line-height: 1.25; color: var(--c-mu); }
      .lever svg { flex: none; width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .lever span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .figure { display: flex; align-items: center; flex-wrap: nowrap; gap: 6px; min-width: 0; }
      .kg { font-size: 0.92rem; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--c-head); white-space: nowrap; }
      .kg.nd { font-weight: 600; color: var(--c-mu); }
      .pct { font-size: 0.76rem; color: var(--c-mu); white-space: nowrap; }
      .tag { display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border-radius: 999px; font-size: 0.7rem; font-weight: 700; line-height: 1.5; white-space: nowrap; background: var(--c-s3); color: var(--c-text2); }
      .tag svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .tag.COMPUTED { background: var(--c-success-bg); color: var(--c-success); }
      .tag.DECLARED { background: transparent; border: 1px dashed var(--c-warning); color: var(--c-warning); }
      .tag.stale { background: var(--c-warning-bg); color: var(--c-warning); }
      .meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; font-size: 0.75rem; color: var(--c-mu); }
      .meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .why { font-size: 0.75rem; line-height: 1.25; color: var(--c-warning); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .scope { font-size: 0.75rem; line-height: 1.25; color: var(--c-mu); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .move { all: unset; box-sizing: border-box; flex: none; display: grid; place-items: center; width: 28px; height: 28px; margin: -4px -4px -4px 0; border-radius: 8px; color: var(--c-accent); cursor: pointer; }
      .move:hover:not(:disabled) { background: var(--c-ok-soft); }
      .move:disabled { color: var(--c-gray-300); cursor: not-allowed; }
      .move svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      @media (prefers-reduced-motion: reduce) { article { transition: none; } }
    `,
  ],
  template: `
    <article [class.compact]="tier() === 'compact'" [style.--card-h.px]="height()" [style.--title-lines]="tier() === 'compact' ? 1 : 2" [style.--accent]="accent()" [attr.data-testid]="'card-' + initiative().id" [attr.data-card-id]="initiative().id">
      <button type="button" class="open" aria-haspopup="dialog" data-testid="card-open" [title]="initiative().name" (click)="open.emit(initiative())">{{ initiative().name }}</button>
      @if (blocked() && canMove() && tier() !== 'tall') {
        <div class="why" [id]="'why-' + initiative().id" data-testid="card-why" [title]="blocked()">{{ blockedShort() ?? blocked() }}</div>
      } @else {
        <div class="lever" [title]="leverLabel()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icon()" /></svg>
          <span>{{ leverLabel() }}</span>
        </div>
      }
      <div class="figure">
        <span class="kg" [class.nd]="kg() === null" data-testid="card-kg">{{ kg() === null ? 'n/d' : '−' + tonnes() }}</span>
        @if (share(); as s) { <span class="pct" data-testid="card-share">{{ s }}</span> }
        <span class="tag" [class]="'tag ' + initiative().evidenceKind" data-testid="card-evidence">
          <svg viewBox="0 0 12 12" aria-hidden="true">
            @switch (initiative().evidenceKind) {
              @case ('COMPUTED') { <path d="M2 6.4 4.9 9.2 10.2 3" /> }
              @case ('ASSUMED') { <path d="M2 4h8M2 8h8M4.5 2.5v3M7.5 6.5v3" /> }
              @default { <path d="M3 3h3v3H4.5L3 8zM7 3h3v3H8.5L7 8z" /> }
            }
          </svg>
          {{ evidence[initiative().evidenceKind] }}
        </span>
        @if (initiative().estimateStale) {
          <span class="tag stale" data-testid="card-stale"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M10 6a4 4 0 1 1-1.2-2.9M10 1.5v2.2H7.8" /></svg>Por reestimar</span>
        }
      </div>
      <div class="meta">
        <span data-testid="card-meta">{{ initiative().ownerLabel || 'Sin responsable' }} · {{ dates() }}</span>
        @if (next(); as n) {
          <button type="button" class="move" data-testid="card-move" [disabled]="!!blocked()" [attr.aria-describedby]="blocked() ? 'why-' + initiative().id : null" [title]="blocked() ?? 'Mover a ' + statusText[n]" [attr.aria-label]="'Mover «' + initiative().name + '» a ' + statusText[n]" (click)="move.emit({ initiative: initiative(), status: n })">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        }
      </div>
      @if (tier() === 'tall') {
        @if (blocked() && canMove()) { <div class="why" [id]="'why-' + initiative().id" data-testid="card-why" [title]="blocked()">{{ blockedShort() ?? blocked() }}</div> }
        @else { <div class="scope" data-testid="card-scope">{{ scope() }}{{ pending() ? ' · declarada, por aceptar' : '' }}</div> }
      }
    </article>
  `,
})
export class InitiativeCardComponent {
  readonly initiative = input.required<Initiative>();
  readonly leverLabel = input.required<string>();
  readonly category = input<LeverCategory>('OTHER');
  readonly baselineKg = input<number | null>(null);
  readonly tier = input<FrameTier>('normal');
  /** Por qué no se puede mover (o `null`): el botón queda deshabilitado y el motivo se ve escrito en la ficha (no solo en el tooltip). */
  readonly blocked = input<string | null>(null);
  /** El mismo motivo en pocas palabras para el renglón de la ficha (que no tiene alto para más de una línea); el completo queda en el tooltip y en el detalle. */
  readonly blockedShort = input<string | null>(null);
  readonly canMove = input(true);
  readonly open = output<Initiative>();
  readonly move = output<{ initiative: Initiative; status: InitiativeStatus }>();

  protected readonly statusText = INITIATIVE_STATUS_TEXT;
  protected readonly evidence = EVIDENCE_TEXT;
  protected readonly height = computed(() => CARD_PX[this.tier()]);
  protected readonly icon = computed(() => CATEGORY_ICON[this.category()]);
  protected readonly kg = computed(() => expectedKg(this.initiative()));
  protected readonly tonnes = computed(() => tonnesText(this.kg()));
  protected readonly share = computed(() => shareText(shareOfBaseline(this.kg(), this.baselineKg())));
  protected readonly dates = computed(() => datesText(this.initiative()));
  protected readonly scope = computed(() => scopeText(this.initiative().scopeFilter));
  protected readonly pending = computed(() => isUnacceptedDeclared(this.initiative()));
  protected readonly next = computed(() => (this.canMove() ? forwardStatus(this.initiative().status) : null));
  protected readonly accent = computed(() => ACCENT[this.initiative().status]);
}

const ACCENT: Readonly<Record<InitiativeStatus, string>> = {
  IDEA: 'var(--c-gray-400)',
  PLANNED: 'var(--c-chart-6)',
  IN_PROGRESS: 'var(--c-primary)',
  COMPLETED: 'var(--c-secondary)',
  CANCELLED: 'var(--c-gray-300)',
};
