import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Lever } from '../../domain/models/reduction';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { ReductionNotesComponent } from './reduction-notes.component';
import { ReductionStateComponent } from './reduction-state.component';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';
import {
  APPLIES_TO_TEXT,
  EVIDENCE_NOTE,
  FORMULA_TEXT,
  GLOSSARY,
  LIMITS,
  METHODOLOGY_ROWS,
  METHODOLOGY_TOPICS,
  MethodologyTopic,
  clampPage,
  collectSources,
  isTemplate,
  leverGroups,
  licenceBadge,
  locationText,
  pageCount,
  pageSlice,
  pathwayValue,
  referenceRange,
} from './reduction-methodology.view';
import { CONFIDENCE_TEXT, TARGET_KIND_TEXT, dateText, equivalentRatePct, pctText, qualityNotes, reductionText } from './reduction.view';

const MAX_REFERENCES = 2;

/**
 * «Metodología»: cómo se calcula tu plan, qué palancas hay y de dónde sale cada referencia, en bloques cortos. Cada tema se lee en su propio panel (sin scroll):
 * lo que depende de tu plan (año base, umbrales, meta) sale de tu plan; palancas, trayectorias y fuentes salen del catálogo del servidor, con su fuente, su año y
 * si su licencia está verificada. Una palanca sin rango de fuente lo dice, y nunca se autocompleta un valor. Los enlaces abren en otra pestaña.
 */
@Component({
  selector: 'app-reduction-methodology',
  imports: [NgTemplateOutlet, ReductionNotesComponent, ReductionStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 8px; min-height: 0; }
      nav { flex: none; }
      .side { display: flex; flex-wrap: wrap; gap: 2px; margin: 0; padding: 2px; list-style: none; border-radius: 10px; background: var(--c-s3); width: fit-content; max-width: 100%; }
      .side button { all: unset; box-sizing: border-box; display: flex; align-items: center; min-height: 34px; padding: 0 12px; border-radius: 8px; font-size: 0.84rem; font-weight: 650; white-space: nowrap; color: var(--c-text2); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
      .side button:hover { background: color-mix(in srgb, var(--c-sf) 80%, transparent); }
      .side button[aria-current='true'] { background: var(--c-sf); color: var(--c-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--c-head) 14%, transparent), inset 0 -2px 0 var(--c-primary); }
      .side button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .pane { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; min-height: 0; padding: 12px 16px 10px; overflow: hidden; }
      .pane > h2 { flex: none; margin: 0 0 8px; font-size: 1rem; }
      .intro { flex: none; margin: 0 0 8px; font-size: 0.84rem; line-height: 1.4; color: var(--c-mu); }
      .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 22px; align-content: start; }
      .grid h3 { margin: 0 0 2px; font-size: 0.86rem; font-weight: 750; color: var(--c-head); }
      .grid p, .grid li { margin: 0; font-size: 0.82rem; line-height: 1.38; color: var(--c-text2); }
      .grid p + p { margin-top: 3px; }
      .grid ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
      .grid strong { color: var(--c-head); font-variant-numeric: tabular-nums; }
      .item { min-width: 0; padding-top: 6px; border-top: 1px solid var(--c-bd); }
      .glossary dt { font-size: 0.86rem; font-weight: 750; color: var(--c-head); }
      .glossary dd { margin: 0 0 6px; font-size: 0.82rem; line-height: 1.38; color: var(--c-text2); }
      .glossary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 22px; margin: 0; align-content: start; }
      .glossary div { min-width: 0; padding-top: 6px; border-top: 1px solid var(--c-bd); }
      .cats { flex: none; margin-bottom: 8px; display: flex; flex-wrap: wrap; }
      .split { display: grid; grid-template-columns: minmax(180px, 0.8fr) minmax(0, 1.6fr); gap: 16px; flex: 1 1 0; min-height: 0; }
      .list { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
      .list ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 2px; }
      .list button { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 36px; padding: 0 10px; border-radius: 8px; font-size: 0.84rem; font-weight: 650; color: var(--c-text2); cursor: pointer; }
      .list button:hover { background: var(--c-s3); }
      .list button[aria-current='true'] { background: var(--c-ok-soft); color: var(--c-accent); }
      .list button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .list .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .detail { min-width: 0; min-height: 0; overflow: hidden; border-left: 1px solid var(--c-bd); padding-left: 16px; }
      .detail h3 { margin: 0 0 2px; font-size: 0.98rem; color: var(--c-head); }
      .detail p { margin: 0 0 6px; font-size: 0.84rem; line-height: 1.4; color: var(--c-text2); }
      .detail h4 { margin: 8px 0 2px; font-size: 0.8rem; font-weight: 750; color: var(--c-head); }
      .ref { margin: 0 0 6px; }
      .tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 6px; }
      .tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; background: var(--c-s3); color: var(--c-text2); font-size: 0.78rem; font-weight: 700; white-space: nowrap; }
      .tag svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .tag.ok { background: var(--c-ok-soft); color: var(--c-accent); }
      .tag.pending { background: var(--c-warning-bg); color: var(--c-warning); }
      .tbl { flex: 1 1 0; min-height: 0; overflow: hidden; }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 0.82rem; }
      caption { padding: 0 0 4px; text-align: left; font-size: 0.8rem; color: var(--c-mu); }
      th, td { padding: 4px 8px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--c-bd); overflow: hidden; }
      thead th { font-size: 0.78rem; font-weight: 700; color: var(--c-text2); }
      tbody th { font-weight: 700; color: var(--c-head); }
      tbody tr { height: 52px; }
      .clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--c-mu); font-weight: 400; }
      .ext { display: inline-flex; align-items: center; gap: 4px; min-height: 28px; font-weight: 700; color: var(--c-accent); text-decoration: underline; text-underline-offset: 2px; }
      .ext svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .ext:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .pager { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 8px; padding-top: 6px; font-size: 0.82rem; color: var(--c-mu); }
      .pager .btn { min-height: 30px; padding: 0 10px; }
      .foot { flex: none; margin: 6px 0 0; font-size: 0.78rem; color: var(--c-mu); }
      @media (max-width: 900px) {
        .grid, .glossary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .split { grid-template-columns: minmax(0, 1fr); }
        .detail { border-left: 0; padding-left: 0; }
      }
      @media (max-width: 640px) { .grid, .glossary { grid-template-columns: minmax(0, 1fr); } }
      @media (prefers-reduced-motion: reduce) { .side button { transition: none; } }
    `,
  ],
  template: `
    <nav aria-label="Temas de la metodología">
      <ul class="side" data-testid="topics">
        @for (t of topics; track t.id) {
          <li><button type="button" [attr.aria-current]="topic() === t.id ? 'true' : null" [attr.data-testid]="'topic-' + t.id" (click)="select(t.id)">{{ t.label }}</button></li>
        }
      </ul>
    </nav>

    <section class="card pane" aria-labelledby="method-title" data-fit data-testid="method-pane">
      <h2 id="method-title">{{ title() }}</h2>

      @switch (topic()) {
        @case ('calc') {
          @if (facade.plan.data(); as p) {
            <div class="grid" data-testid="calc">
              <div class="item">
                <h3>Tu línea base</h3>
                <p><strong>{{ p.baselineYear }}</strong>@if (p.baseline; as b) { · versión {{ b.version }}, congelada el {{ date(b.computedAt) }}} @else if (p.status === 'DRAFT') { · se congela al activar el plan} @else { · congelada al activar el plan}.</p>
                <p>No cambia porque tu operación crezca o baje. Solo se recalcula, con motivo y nota, si cambia tu estructura o tu método, corriges un error o se completan viajes.</p>
                <p>Te avisamos cuando la diferencia con tus viajes de hoy llega a <strong>{{ pct(p.significanceThresholdPct) }}</strong>.</p>
              </div>
              <div class="item">
                <h3>Tu meta y tu trayectoria</h3>
                <p><strong>{{ kindText(p.targetKind) }} · {{ reduction(p) }}</strong> para {{ p.targetYear }}@if (rate(p); as r) { · equivale a {{ pct(r) }} por año}.</p>
                <p>@if (p.pathwayKind === 'LINEAR') { La trayectoria baja un tramo igual cada año desde la línea base. } @else { La trayectoria sigue los hitos que definiste año a año. }Las trayectorias de referencia son opcionales: tú decides si las adoptas.</p>
              </div>
              <div class="item">
                <h3>Esperado y observado</h3>
                <p><strong>Esperada:</strong> lo que calculan tus iniciativas sobre tus datos. Es una simulación.</p>
                <p><strong>Observada:</strong> tu línea base menos lo que realmente emites. Incluye cambios de actividad y de flota, y no se reparte entre iniciativas.</p>
              </div>
              <div class="item">
                <h3>Cómo sabes si vas al ritmo</h3>
                <ul data-testid="status-rule">
                  <li><strong>Vas al ritmo:</strong> hasta {{ pct(p.tolOkPct) }} de brecha frente a lo esperado.</li>
                  <li><strong>En riesgo:</strong> más de {{ pct(p.tolOkPct) }} y hasta {{ pct(p.tolRiskPct) }}.</li>
                  <li><strong>Fuera de ritmo:</strong> más de {{ pct(p.tolRiskPct) }}.</li>
                  <li><strong>Faltan datos:</strong> sin un mes completo o con cobertura menor a {{ pct(p.minCoveragePct) }}.</li>
                </ul>
              </div>
              <div class="item">
                <h3>Confianza</h3>
                <p>Alta, media o baja según cuántos de tus viajes están calculados y cuántos usan rendimiento real o declarado.</p>
                @if (facade.progress.data(); as g) { <p data-testid="confidence">Hoy: <strong>{{ confidence[g.confidence.level] }}</strong>@if (g.confidence.reasons.length > 0) { · {{ g.confidence.reasons[0] }}}</p> }
              </div>
              <div class="item">
                <h3>Qué medimos</h3>
                <p>kg CO₂ por combustión en el vehículo (TTW), sin CH₄ ni N₂O. Toda cifra sale de tus viajes con la misma regla que el resto de la plataforma.</p>
                @if (p.baseline; as b) { <p>Metodología {{ b.methodologyVersion }}.</p> }
              </div>
            </div>
          }
        }

        @case ('levers') {
          <p class="intro">{{ evidenceNote }}</p>
          <app-reduction-state [status]="leversGate()" [error]="facade.levers.error()" (retry)="facade.loadCatalog()">
            @if (groups().length === 0) {
              <p class="muted" data-testid="levers-empty">El catálogo no tiene palancas disponibles para tu empresa.</p>
            } @else {
              <div class="seg cats" role="group" aria-label="Categoría de palanca" data-testid="cats">
                @for (g of groups(); track g.category) {
                  <button type="button" [attr.aria-pressed]="group().category === g.category" [attr.data-testid]="'cat-' + g.category" (click)="selectCategory(g.category)">{{ g.label }} ({{ g.levers.length }})</button>
                }
              </div>
              <div class="split">
                <div class="list">
                  <ul data-testid="lever-list">
                    @for (l of leverPage(); track l.code) {
                      <li>
                        <button type="button" [attr.aria-current]="current()?.code === l.code ? 'true' : null" [attr.data-testid]="'lever-' + l.code" (click)="pick(l.code)">
                          <span class="name">{{ l.name }}</span>
                          @if (!l.computable) { <span class="sr-only">(sin cálculo)</span> }
                        </button>
                      </li>
                    }
                  </ul>
                  @if (leverPages() > 1) { <ng-container *ngTemplateOutlet="pagerTpl; context: { $implicit: 'levers' }" /> }
                </div>
                @if (current(); as l) {
                  <article class="detail" aria-live="polite" data-testid="lever-detail">
                    <h3>{{ l.name }}</h3>
                    @if (l.description) { <p>{{ l.description }}</p> }
                    <div class="tags">
                      <span class="tag">{{ formula[l.formulaType].label }}</span>
                      <span class="tag" [class.ok]="l.computable" data-testid="computable">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="l.computable ? icons.check : icons.dash" /></svg>{{ l.computable ? 'Se calcula con tus datos' : 'No se cuantifica todavía' }}
                      </span>
                    </div>
                    <p>{{ formula[l.formulaType].how }}</p>
                    <h4>Qué necesitas indicar</h4>
                    <p data-testid="lever-inputs">{{ inputsText(l) }}</p>
                    <h4>Referencia con fuente</h4>
                    @for (r of shownRefs(l); track r.id) {
                      <p class="ref" data-testid="lever-ref">
                        @if (range(r); as rg) { <strong>{{ rg }}</strong> }
                        @if (r.scopeText) { · {{ r.scopeText }} }
                        <br />
                        <span class="muted small">{{ r.source?.shortName ?? r.sourceShortName ?? 'Fuente' }}@if (r.referenceYear) { {{ r.referenceYear }} }@if (location(r); as at) { · {{ at }} }</span>
                        @if (r.source) { <span class="tag" [class.ok]="r.source.licenceVerified" [class.pending]="!r.source.licenceVerified">{{ badge(r.source.licenceVerified).text }}</span> }
                        @if (r.caveats) { <br /><span class="muted small">Ojo: {{ r.caveats }}</span> }
                      </p>
                    } @empty {
                      <p class="muted" data-testid="no-range">Sin rango de fuente: el impacto sale solo de tus datos y de tu supuesto, y no se completa ningún valor por ti.</p>
                    }
                    @if (extraRefs(l) > 0) { <p class="muted small">y {{ extraRefs(l) }} más en Fuentes.</p> }
                  </article>
                }
              </div>
            }
          </app-reduction-state>
        }

        @case ('pathways') {
          <p class="intro">Plantillas opcionales: ninguna se impone ni viene elegida. Las de contexto nacional te sirven para comparar, no para fijar tu meta.</p>
          <app-reduction-state [status]="facade.pathwayReferences.status()" [error]="facade.pathwayReferences.error()" (retry)="facade.loadCatalog()">
            @if (pathways().length === 0) {
              <p class="muted" data-testid="pathways-empty">El catálogo no tiene trayectorias de referencia disponibles.</p>
            } @else {
              <div class="tbl">
                <table data-testid="pathways-table">
                  <caption class="sr-only">Trayectorias de referencia con su valor, a qué objetivo aplican y su fuente.</caption>
                  <thead><tr><th scope="col" style="width: 38%">Referencia</th><th scope="col">Valor</th><th scope="col">Aplica a</th><th scope="col">Fuente</th></tr></thead>
                  <tbody>
                    @for (r of pathwayPage(); track r.id) {
                      <tr data-testid="pathway-row">
                        <th scope="row">{{ r.label }}<span class="clamp">{{ r.scopeText ?? '' }}</span></th>
                        <td><strong>{{ value(r) }}</strong><span class="clamp">{{ isTemplate(r) ? 'Plantilla' : 'Solo contexto' }}</span></td>
                        <td>{{ appliesTo[r.appliesTo] }}</td>
                        <td>{{ r.source?.shortName ?? r.sourceShortName ?? '—' }}@if (location(r); as at) { <span class="clamp">{{ at }}</span> }</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (pathwayPages() > 1) { <ng-container *ngTemplateOutlet="pagerTpl; context: { $implicit: 'pathways' }" /> }
            }
          </app-reduction-state>
        }

        @case ('quality') {
          <div class="grid" data-testid="limits">
            @for (l of limits; track l.id) {
              <div class="item"><h3>{{ l.title }}</h3><p>{{ l.text }}</p></div>
            }
          </div>
          @if (liveNotes().length > 0) {
            <h3 class="small" style="margin: 10px 0 4px">Hoy en tu plan</h3>
            <app-reduction-notes [notes]="liveNotes()" [limit]="frame.tier() === 'compact' ? 1 : 2" ariaLabel="Calidad del dato de tu plan" />
          }
        }

        @case ('glossary') {
          <dl class="glossary" data-testid="glossary">
            @for (g of glossary; track g.term) { <div><dt>{{ g.term }}</dt><dd>{{ g.meaning }}</dd></div> }
          </dl>
        }

        @case ('sources') {
          <p class="intro">Estas son las fuentes que citan las palancas y las trayectorias de arriba. «Licencia verificada» quiere decir que se confirmó que el documento se puede citar; «por confirmar», que todavía no.</p>
          <app-reduction-state [status]="catalogGate()" [error]="facade.levers.error() ?? facade.pathwayReferences.error()" (retry)="facade.loadCatalog()">
            @if (sources().length === 0) {
              <p class="muted" data-testid="sources-empty">El catálogo no cita fuentes todavía.</p>
            } @else {
              <div class="tbl">
                <table data-testid="sources-table">
                  <caption class="sr-only">Fuentes del catálogo con su año, el estado de su licencia y el enlace al documento.</caption>
                  <thead><tr><th scope="col" style="width: 42%">Fuente</th><th scope="col" style="width: 12%">Año</th><th scope="col">Licencia</th><th scope="col" style="width: 22%">Documento</th></tr></thead>
                  <tbody>
                    @for (s of sourcePage(); track s.key) {
                      <tr data-testid="source-row">
                        <th scope="row">{{ s.name }}<span class="clamp">{{ s.institution ?? '' }}</span></th>
                        <td>{{ s.year ?? '—' }}</td>
                        <td>
                          <span class="tag" [class.ok]="s.licenceVerified === true" [class.pending]="s.licenceVerified === false" data-testid="source-badge">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="s.licenceVerified === true ? icons.check : s.licenceVerified === false ? icons.clock : icons.dash" /></svg>{{ badge(s.licenceVerified).text }}
                          </span>
                        </td>
                        <td>
                          @if (s.url) {
                            <a class="ext" [href]="s.url" target="_blank" rel="noopener noreferrer" data-testid="source-link">Abrir<span class="sr-only"> {{ s.name }} (se abre en otra pestaña)</span><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.external" /></svg></a>
                          } @else { <span class="muted">Sin enlace</span> }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (sourcePages() > 1) { <ng-container *ngTemplateOutlet="pagerTpl; context: { $implicit: 'sources' }" /> }
            }
          </app-reduction-state>
        }
      }
    </section>

    <ng-template #pagerTpl let-kind>
      <div class="pager" data-testid="pager">
        <span aria-live="polite">{{ pagerText(kind) }}</span>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="page-prev" [disabled]="pageOf(kind) === 0" (click)="goTo(kind, pageOf(kind) - 1)">Anterior</button>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="page-next" [disabled]="pageOf(kind) >= pagesOf(kind) - 1" (click)="goTo(kind, pageOf(kind) + 1)">Siguiente</button>
      </div>
    </ng-template>
  `,
})
export class ReductionMethodologyComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);

  protected readonly topics = METHODOLOGY_TOPICS;
  protected readonly formula = FORMULA_TEXT;
  protected readonly appliesTo = APPLIES_TO_TEXT;
  protected readonly confidence = CONFIDENCE_TEXT;
  protected readonly glossary = GLOSSARY;
  protected readonly limits = LIMITS;
  protected readonly evidenceNote = EVIDENCE_NOTE;
  protected readonly isTemplate = isTemplate;
  protected readonly icons = {
    check: 'M5 12.5l4.5 4.5L19 7.5',
    clock: 'M12 3a9 9 0 1 0 .01 0M12 7.5V12l3 2',
    dash: 'M6 12h12',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  } as const;

  protected readonly topic = signal<MethodologyTopic>('calc');
  private readonly category = signal<string | null>(null);
  private readonly leverCode = signal<string | null>(null);
  private readonly pages = signal<Readonly<Record<'levers' | 'pathways' | 'sources', number>>>({ levers: 0, pathways: 0, sources: 0 });

  protected readonly title = computed(() => METHODOLOGY_TOPICS.find((t) => t.id === this.topic())?.label ?? '');
  protected readonly groups = computed(() => leverGroups(this.facade.levers.data() ?? []));
  protected readonly group = computed(() => this.groups().find((g) => g.category === this.category()) ?? this.groups()[0]);
  private readonly leverSize = computed(() => METHODOLOGY_ROWS.levers[this.frame.tier()]);
  protected readonly leverPages = computed(() => pageCount(this.group()?.levers.length ?? 0, this.leverSize()));
  protected readonly leverPage = computed(() => pageSlice(this.group()?.levers ?? [], this.pages().levers, this.leverSize()));
  /** La palanca abierta: la elegida si está en esta página, si no la primera de la página. */
  protected readonly current = computed<Lever | undefined>(() => this.leverPage().find((l) => l.code === this.leverCode()) ?? this.leverPage()[0]);

  protected readonly pathways = computed(() => this.facade.pathwayReferences.data() ?? []);
  private readonly pathwaySize = computed(() => METHODOLOGY_ROWS.pathways[this.frame.tier()]);
  protected readonly pathwayPages = computed(() => pageCount(this.pathways().length, this.pathwaySize()));
  protected readonly pathwayPage = computed(() => pageSlice(this.pathways(), this.pages().pathways, this.pathwaySize()));

  protected readonly sources = computed(() => collectSources(this.facade.levers.data() ?? [], this.facade.pathwayReferences.data() ?? []));
  private readonly sourceSize = computed(() => METHODOLOGY_ROWS.sources[this.frame.tier()]);
  protected readonly sourcePages = computed(() => pageCount(this.sources().length, this.sourceSize()));
  protected readonly sourcePage = computed(() => pageSlice(this.sources(), this.pages().sources, this.sourceSize()));

  protected readonly leversGate = computed<ResourceStatus>(() => this.facade.levers.status());
  protected readonly catalogGate = computed<ResourceStatus>(() => {
    const [a, b] = [this.facade.levers.status(), this.facade.pathwayReferences.status()];

    return a === 'error' || b === 'error' ? 'error' : a === 'ready' && b === 'ready' ? 'ready' : 'loading';
  });
  /** Avisos reales de la línea base congelada del plan (rendimiento de referencia, cobertura); sin línea base congelada no hay nada que decir. */
  protected readonly liveNotes = computed(() => {
    const plan = this.facade.plan.data();

    return plan?.baseline ? qualityNotes(plan.baseline, null, plan.minCoveragePct) : [];
  });

  constructor() {
    if (this.facade.levers.status() === 'idle' || this.facade.pathwayReferences.status() === 'idle') this.facade.loadCatalog();
  }

  protected select(topic: MethodologyTopic): void {
    this.topic.set(topic);
  }

  protected selectCategory(category: string): void {
    this.category.set(category);
    this.leverCode.set(null);
    this.pages.update((p) => ({ ...p, levers: 0 }));
  }

  protected pick(code: string): void {
    this.leverCode.set(code);
  }

  protected pageOf(kind: 'levers' | 'pathways' | 'sources'): number {
    const total = { levers: this.group()?.levers.length ?? 0, pathways: this.pathways().length, sources: this.sources().length }[kind];
    const size = { levers: this.leverSize(), pathways: this.pathwaySize(), sources: this.sourceSize() }[kind];

    return clampPage(this.pages()[kind], total, size);
  }

  protected pagesOf(kind: 'levers' | 'pathways' | 'sources'): number {
    return { levers: this.leverPages(), pathways: this.pathwayPages(), sources: this.sourcePages() }[kind];
  }

  protected goTo(kind: 'levers' | 'pathways' | 'sources', page: number): void {
    this.pages.update((p) => ({ ...p, [kind]: Math.max(0, Math.min(page, this.pagesOf(kind) - 1)) }));
  }

  protected pagerText(kind: 'levers' | 'pathways' | 'sources'): string {
    return `Página ${this.pageOf(kind) + 1} de ${this.pagesOf(kind)}`;
  }

  protected inputsText(lever: Lever): string {
    if (lever.inputFields.length === 0) return 'Ninguna: esta palanca no tiene campos para calcular.';

    return lever.inputFields.map((f) => `${f.label}${f.unit ? ` (${f.unit})` : ''}${f.required ? '' : ', opcional'}`).join(' · ');
  }

  protected shownRefs(lever: Lever): Lever['references'] {
    return lever.references.slice(0, MAX_REFERENCES);
  }

  protected extraRefs(lever: Lever): number {
    return Math.max(0, lever.references.length - MAX_REFERENCES);
  }

  protected readonly range = referenceRange;
  protected readonly location = locationText;
  protected readonly badge = licenceBadge;
  protected readonly value = pathwayValue;
  protected readonly pct = (value: number): string => pctText(value, value % 1 === 0 ? 0 : 1);
  protected readonly date = dateText;
  protected readonly reduction = reductionText;
  protected readonly rate = equivalentRatePct;
  protected readonly kindText = (kind: keyof typeof TARGET_KIND_TEXT): string => TARGET_KIND_TEXT[kind];
}
