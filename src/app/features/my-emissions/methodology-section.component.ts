import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { MethodologyRef, Methodology } from '../../domain/models/methodology';
import { reviewLabel } from '../dashboard/methodology.view';
import { MySectionComponent } from './my-emissions-section.component';
import { NoteChipComponent } from './note-chip.component';
import { SECTION_BODY_STYLES } from './my-emissions.styles';

/**
 * «Metodología»: resumen de la declaración metodológica vigente (versión, alcance, unidad, de dónde sale el dato, estado de revisión y lo que NO se declara) con un botón
 * que abre el detalle completo, el mismo diálogo «Metodología y calidad del dato» del Resumen. Todo texto sale del servidor; no se afirma conformidad con ninguna norma.
 */
@Component({
  selector: 'app-methodology-section',
  imports: [MySectionComponent, NoteChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SECTION_BODY_STYLES,
    `
      .body { container-type: inline-size; display: grid; gap: 12px; }
      .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 28px; }
      ul { margin: 0; padding-left: 18px; display: grid; gap: 2px; font-size: 0.86rem; line-height: 1.35; color: var(--c-text2); }
      .review { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; }
      .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .chips { display: flex; margin-top: 6px; }
      .review .note { flex: 1 1 280px; }
      @container (max-width: 640px) { .cols { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <app-me-section title="Metodología" testId="section-methodology" [status]="status()" [error]="error()" (retry)="retry.emit()">
      @if (methodology(); as m) {
        <div class="body">
          <p class="note" data-testid="method-version"><b>Versión {{ ref()?.version ?? m.declaration.version }}</b> · {{ m.declaration.name }}</p>
          <div class="cols">
            <div>
              <h3>Alcance y unidad</h3>
              <p class="note" data-testid="method-scope"><b>{{ m.declaration.scope.boundary }}</b> · {{ m.declaration.scope.label }}</p>
              <p class="note" style="margin-top: 4px" data-testid="method-unit"><b>{{ m.declaration.unit.label }}</b></p>
              <div class="chips">
                <app-me-note label="Detalle del alcance y la unidad"><span>{{ m.declaration.scope.description }} {{ m.declaration.unit.statement }}</span></app-me-note>
              </div>
            </div>
            <div>
              <h3>De dónde sale el dato</h3>
              <ul data-testid="method-origins">@for (o of m.declaration.activityDataOrigins; track o.key) { <li [attr.title]="o.meaning"><b>{{ o.label }}</b></li> }</ul>
              <div class="chips"><app-me-note label="Qué significa cada origen">@for (o of m.declaration.activityDataOrigins; track o.key) { <span style="display: block"><b>{{ o.label }}.</b> {{ o.meaning }}</span> }</app-me-note></div>
            </div>
          </div>
          <div class="review" data-testid="method-claims">
            <span class="tag warn" data-testid="method-review">{{ review(m.declaration.reviewStatus) }}</span>
            <span class="note">{{ m.declaration.approvalNote }}</span>
          </div>
          <div class="actions">
            @if (m.declaration.notClaimed.length > 0) { <app-me-note label="Qué no se declara"><b data-testid="method-not-claimed">{{ m.declaration.notClaimed.join(' ') }}</b></app-me-note> }
            <button type="button" class="btn btn-secondary btn-sm" data-testid="method-open" (click)="open.emit()">Ver la metodología completa</button>
          </div>
        </div>
      }
    </app-me-section>
  `,
})
export class MethodologySectionComponent {
  readonly methodology = input<Methodology | null>(null);
  /** Referencia de la metodología que acompaña a la huella (versión vigente para el periodo); opcional. */
  readonly ref = input<MethodologyRef | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly retry = output();
  readonly open = output();

  protected readonly review = reviewLabel;
}
