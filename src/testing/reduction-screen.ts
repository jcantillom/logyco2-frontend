import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReductionComponent } from '../app/features/reduction/reduction.component';
import { SessionStore } from '../app/core/auth/session.store';
import { PlanDto, PathwayDto, ProgressDto } from '../app/infrastructure/dto/reduction.dto';
import { REDUCED_MOTION } from '../app/features/reports/reports-motion';
import { buildUser, membership, ORG_ENVIA } from './builders';
import { provideTestApp, signInAs } from './providers';
import { PLAN_URL, REDUCTION_URL, baselineVersionsDto, initiativeDto, pathwayDto, planDto, planSummaryDto, progressDto } from './reduction';

/** Una lista llega paginada (`meta.pagination`); aquí, siempre en una sola página. */
export const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});

/** Zona de contenido del shell: la ventana menos el menú superior y los márgenes (706 px a 800). */
export const usable = (innerHeight: number): number => innerHeight - 94;

/**
 * Arma el módulo «Plan de reducción» completo (contenedor, pestañas y facade reales, HTTP simulado) para probar una pestaña dentro de su marco: la ventana se imita
 * con un `main` de alto fijo que desborda con scroll, igual que el shell, para medir que la pantalla no necesita desplazarse.
 */
export class ReductionScreen {
  fixture!: ComponentFixture<ReductionComponent>;
  http!: HttpTestingController;
  frame?: HTMLElement;

  readonly el = (): HTMLElement => this.fixture.nativeElement as HTMLElement;
  readonly q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => this.el().querySelector<T>(selector);
  readonly all = (selector: string): HTMLElement[] => Array.from(this.el().querySelectorAll<HTMLElement>(selector));
  readonly text = (selector: string): string => (this.q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      this.fixture.detectChanges();
      await this.fixture.whenStable();
    }
  }

  reply(url: string, body: unknown): void {
    this.http.expectOne((r) => r.url === url).flush(ok(body));
  }

  fail(url: string, status = 500, code = 'X'): void {
    this.http.expectOne((r) => r.url === url).flush({ error: { code, message: 'x' } }, { status, statusText: 'Error' });
  }

  create(roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [ReductionComponent], providers: [...provideTestApp(), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    this.http = TestBed.inject(HttpTestingController);
    this.fixture = TestBed.createComponent(ReductionComponent);
    this.fixture.detectChanges();
  }

  /** Abre con un plan en pantalla (pestaña Resumen); un plan activo pide trayectoria anual y seguimiento. */
  async open(options: { plan?: PlanDto; progress?: ProgressDto; pathway?: PathwayDto; roles?: string[] } = {}): Promise<void> {
    const plan = options.plan ?? planDto();

    this.create(options.roles);
    await this.settle();
    this.reply(`${REDUCTION_URL}/plans`, [planSummaryDto({ status: plan.status })]);
    this.reply(PLAN_URL, plan);
    if (plan.baseline) this.reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
    this.reply(`${PLAN_URL}/initiatives`, [initiativeDto()]);
    await this.settle();
    if (plan.status === 'ACTIVE') {
      this.reply(`${PLAN_URL}/pathway`, options.pathway ?? pathwayDto());
      this.reply(`${PLAN_URL}/progress`, options.progress ?? progressDto());
      await this.settle();
    }
  }

  /** Cambia de pestaña con el clic de la persona. */
  async goTo(id: string): Promise<void> {
    this.q<HTMLElement>(`#rd-tab-${id}`)!.click();
    await this.settle();
  }

  /** Imita el `main` del shell para medir el ajuste al alto. */
  async mount(height: number, width: number): Promise<void> {
    this.frame = document.createElement('main');
    this.frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
    document.body.appendChild(this.frame);
    this.frame.appendChild(this.el());
    await new Promise((resolve) => setTimeout(resolve, 60));
    await this.settle();
  }

  cleanup(): void {
    this.http?.match(() => true);
    this.frame?.remove();
  }
}
