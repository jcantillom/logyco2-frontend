import { Injectable, computed, inject, signal } from '@angular/core';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { PeriodRange } from '../../domain/models/period';
import { Consolidation, ReconciliationLink } from '../../domain/models/reconciliation';
import { ReconciliationRepository } from '../../domain/repositories/reconciliation.repositories';
import { CalendarPreset, PeriodPreset, presetRange, validCustomRange } from '../my-emissions/my-emissions.period';
import { ReconciliationLinksFacade } from './reconciliation-links.facade';

/**
 * Consolidado de la empresa activa con una empresa vinculada: elige el vínculo y el periodo (como «Mis emisiones», abre en todo el historial) y
 * pide al servidor el consolidado físico. Solo se pide si ambas empresas comparten resultados (si no, el servidor respondería 403 `CONSENT_REQUIRED`
 * y la pantalla explica quién debe activarlo). Todo lo que muestra lo calcula el servidor; el cliente no suma ni reparte cifras.
 * Cambiar de empresa descarta todo.
 */
@Injectable({ providedIn: 'root' })
export class ConsolidationFacade {
  private readonly repository = inject(ReconciliationRepository);
  private readonly context = inject(OrganizationContext);
  private readonly registry = inject(ContextResetRegistry);
  private readonly linksFacade = inject(ReconciliationLinksFacade);

  readonly consolidation = this.registry.track(new ScopedResource<Consolidation>());
  readonly relationshipId = signal<string | null>(null);
  readonly preset = signal<PeriodPreset>('all');
  readonly customFrom = signal('');
  readonly customTo = signal('');

  /** Vínculos elegibles: los vigentes primero y luego los finalizados (de estos solo se ve lo ya acordado). */
  readonly links = computed<readonly ReconciliationLink[]>(() => [...(this.linksFacade.links.data() ?? [])].sort((a, b) => Number(a.status === 'ENDED') - Number(b.status === 'ENDED')));
  readonly selectedLink = computed(() => this.links().find((link) => link.relationshipId === this.relationshipId()) ?? null);
  readonly linksStatus = computed(() => this.linksFacade.links.status());
  readonly linksError = computed(() => this.linksFacade.links.error());
  /** Rango a mano incompleto o inválido: no se pide nada y la pantalla lo explica. */
  readonly customInvalid = computed(() => this.preset() === 'custom' && !validCustomRange(this.customFrom(), this.customTo()));
  /** Periodo pedido; `null` = todo el historial (o rango a mano inválido, que no se pide). */
  readonly period = computed<PeriodRange | null>(() => {
    const preset = this.preset();

    if (preset === 'custom') return validCustomRange(this.customFrom(), this.customTo()) ? { from: this.customFrom(), to: this.customTo() } : null;
    if (preset === 'data') return null;

    const range = presetRange(preset as CalendarPreset, new Date());

    return range === 'ALL' ? null : range;
  });

  constructor() {
    this.registry.track({
      reset: () => {
        this.relationshipId.set(null);
        this.preset.set('all');
        this.customFrom.set('');
        this.customTo.set('');
      },
    });
  }

  /** Pide los vínculos de la empresa activa; al llegar, `sync` elige uno y pide su consolidado. */
  loadLinks(): void {
    this.linksFacade.load({ background: this.linksFacade.links.data() !== null });
  }

  /** Mantiene un vínculo elegido válido (el que ya estaba, si sigue existiendo; si no, el primero que comparte resultados o el primero) y pide su consolidado. */
  sync(): void {
    const all = this.links();

    if (all.length === 0) {
      this.relationshipId.set(null);

      return this.consolidation.reset();
    }

    if (!all.some((link) => link.relationshipId === this.relationshipId())) this.relationshipId.set((all.find((link) => link.resultsShared) ?? all[0]).relationshipId);

    this.load();
  }

  /** Pide el consolidado del vínculo y el periodo vigentes. */
  load(): void {
    const organizationId = this.context.activeOrganizationId();
    const link = this.selectedLink();

    if (!organizationId || !link || !link.resultsShared || this.customInvalid()) return this.consolidation.reset();

    this.consolidation.load(this.repository.consolidation(organizationId, link.relationshipId, this.period()), { keepData: false });
  }

  selectLink(relationshipId: string): void {
    this.relationshipId.set(relationshipId);
    this.load();
  }

  selectPreset(preset: PeriodPreset): void {
    this.preset.set(preset);
    this.load();
  }

  setCustomRange(from: string, to: string): void {
    this.customFrom.set(from);
    this.customTo.set(to);
    this.load();
  }
}
