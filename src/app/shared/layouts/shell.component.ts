import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterEveryRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { OrganizationContext, reloadOnContextChange } from '../../core/org/organization-context';
import { BiAvailabilityStore } from '../../core/org/bi-availability.store';
import { OrganizationLogoStore } from '../../core/org/logo.store';
import { ActionsBellComponent } from './actions-bell.component';
import { ShellActions } from './shell-actions';
import { NAV_AUTO_FIT } from './nav-auto-fit';
import { roleLabel } from '../ui/labels';
import { SIDEBAR_STYLES } from './sidebar.styles';
import { LogoComponent } from '../ui/logo.component';
import { BreadcrumbsComponent } from './breadcrumbs.component';
import { ContextSwitchComponent } from './context-switch.component';
import { HELP_ITEM, NAV_GROUPS, NAV_ITEMS, NavGroupId } from './nav-items';
import { SessionStore } from '../../core/auth/session.store';
import { UserMenuComponent } from './user-menu.component';

@Component({
  selector: 'app-shell',
  imports: [ActionsBellComponent, RouterOutlet, RouterLink, RouterLinkActive, LogoComponent, BreadcrumbsComponent, ContextSwitchComponent, UserMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    SIDEBAR_STYLES,
    `
      .company { position: relative; border: 1px solid var(--sb-line); border-radius: var(--radius-sm); padding: 8px; }
      .company-btn { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; padding: 4px; border-radius: var(--radius-sm); cursor: default; }
      .company-ico { display: grid; place-items: center; width: 36px; height: 36px; flex: none; border-radius: var(--radius-sm); background: var(--sb-hover); color: var(--sb-accent); }
      .company-ico.has-logo { background: var(--c-sf); padding: 4px; }
      .company-ico img { width: 100%; height: 100%; object-fit: contain; border-radius: 4px; }
      .company-ico svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .company .txt { min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
      .company .txt strong { color: var(--sb-active-fg); font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .company .txt span { color: var(--sb-fg-muted); font-size: 0.78rem; }
      .main-col { min-width: 0; display: flex; flex-direction: column; background: linear-gradient(180deg, var(--c-m1), var(--c-m2)); }
      .topbar { position: sticky; top: 0; z-index: 40; min-height: var(--header-h); display: flex; align-items: center; gap: 12px; padding: 0 24px; background: var(--c-top); backdrop-filter: saturate(160%) blur(10px); border-bottom: 1px solid var(--c-bd); box-shadow: 0 6px 20px color-mix(in srgb, var(--c-gray) 4%, transparent); }
      .topbar .spacer { flex: 1; }
      .burger, .header-logo { display: none; }
      /* Una sola regla de contenedor para todas las pantallas: mismo ancho máximo y mismo borde izquierdo (los títulos quedan alineados de una página a otra). */
      main { padding: 22px 28px 22px; display: flex; flex-direction: column; gap: 16px; max-width: 1680px; width: 100%; margin: 0 auto; outline: none; }
      /* Pantallas de una sola vista (dato «fit» de la ruta): el área de contenido mide el alto de la ventana y se desplaza solo si no alcanza. */
      @media (min-width: 901px) and (min-height: 600px) {
        .shell.fit { height: 100dvh; min-height: 0; grid-template-rows: minmax(0, 1fr); overflow: hidden; }
        .shell.fit .main-col { height: 100dvh; min-height: 0; overflow: hidden; }
        .shell.fit main { flex: 1 1 0; min-height: 0; overflow-y: auto; padding-top: 14px; padding-bottom: 16px; scrollbar-width: thin; }
      }
      @media (max-width: 900px) {
        .burger { display: inline-flex; }
        .header-logo { display: inline-flex; margin-right: auto; }
        .topbar { padding: 0 14px; gap: 8px; flex-wrap: wrap; }
        main { padding: 16px 14px; }
        .crumbs { display: none; }
      }
    `,
  ],
  template: `
    <a class="skip-link" href="#main-content">Saltar al contenido principal</a>
    <div class="shell" [class.fit]="fit()" [class.collapsed]="collapsed()" [class.mobile-open]="mobileOpen()">
      <aside class="sidebar" aria-label="Barra lateral">
        <a class="brand" routerLink="/resumen" aria-label="LoGyCO₂, ir al inicio">
          @if (collapsed()) {
            <app-logo variant="mark" theme="dark" [size]="40" motion="hover" />
          } @else {
            <app-logo variant="compact" theme="dark" [size]="40" motion="hover" />
          }
        </a>
        <div class="company">
          @let active = context.activeMembership();
          <button type="button" class="company-btn" [attr.title]="collapsed() ? (active?.organization?.name ?? 'Sin empresa') : null">
            <span class="company-ico" [class.has-logo]="logo.url()" aria-hidden="true">@if (logo.url(); as src) { <img [src]="src" alt="" /> } @else { <svg viewBox="0 0 24 24"><path d="M3 21h18M6 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M15 9h3a1 1 0 0 1 1 1v11M9 8h2M9 12h2M9 16h2" /></svg> }</span>
            <span class="txt"><strong>{{ active?.organization?.name ?? 'Sin empresa' }}</strong><span>{{ roleText() }}</span></span>
          </button>
        </div>
        <nav #nav aria-label="Navegación principal">
          @for (group of groups(); track group.id) {
            <div class="group" [class.single]="!group.collapsible">
              @if (group.collapsible) {
                <button type="button" class="group-toggle" [id]="'nav-toggle-' + group.id" [attr.aria-expanded]="isOpen(group)" [attr.aria-controls]="'nav-group-' + group.id" (click)="toggle(group.id)">
                  {{ group.title }}
                  <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
                </button>
              }
              @if (isOpen(group)) {
                <!-- Una categoría de una sola opción no lleva encabezado: el título solo repetiría el nombre del enlace; se conserva como nombre accesible de la lista. -->
                <ul [id]="'nav-group-' + group.id" [attr.aria-labelledby]="group.collapsible ? 'nav-toggle-' + group.id : null" [attr.aria-label]="group.collapsible ? null : group.title">
                  @for (item of group.items; track item.path) {
                    <li>
                      <a class="nav-link" [class.top]="!group.collapsible" [class.soon-item]="item.soon" [routerLink]="item.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!item.exact }" ariaCurrentWhenActive="page" [attr.aria-label]="item.soon ? item.label + ' · Próximamente' : null" [attr.title]="collapsed() ? item.label : (item.soon ? 'Próximamente' : null)">
                        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="item.icon" /></svg>
                        <span class="label">{{ item.label }}</span>
                        @if (item.soon) { <span class="pill">Próximamente</span> }
                      </a>
                    </li>
                  }
                </ul>
              }
            </div>
          }
        </nav>
        <div class="side-foot">
          <a class="nav-link help" [routerLink]="help.path" routerLinkActive="active" ariaCurrentWhenActive="page" [attr.title]="collapsed() ? help.label : null">
            <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="help.icon" /></svg>
            <span class="label">{{ help.label }}</span>
          </a>
          <button type="button" class="collapse-btn" [attr.aria-label]="collapsed() ? 'Expandir barra lateral' : 'Contraer barra lateral'" [attr.aria-expanded]="!collapsed()" (click)="collapsed.set(!collapsed())">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6M20 4v16" /></svg><span class="label">Contraer menú</span>
          </button>
          <span class="txt">Una plataforma de LOGYCA</span>
        </div>
      </aside>
      <div class="backdrop" (click)="mobileOpen.set(false)" aria-hidden="true"></div>

      <div class="main-col">
        <header class="topbar">
          <button type="button" class="btn btn-ghost btn-icon burger" aria-label="Abrir menú de navegación" [attr.aria-expanded]="mobileOpen()" (click)="mobileOpen.set(!mobileOpen())">☰</button>
          <a class="header-logo" routerLink="/resumen" aria-label="LoGyCO₂, ir al inicio"><app-logo variant="mark" theme="light" [size]="34" /></a>
          <div class="crumbs"><app-breadcrumbs rootLabel="Mi empresa" rootLink="/resumen" /></div>
          <span class="spacer"></span>
          <app-context-switch />
          <app-actions-bell [alerts]="home.actions()" [pending]="home.pending()" [withNotifications]="hasNotifications()" />
          <app-user-menu [identity]="true" />
        </header>
        <main id="main-content" tabindex="-1" [class.wide]="wide()">
          @if (context.activeAccessLost()) {
            <div class="alert alert-danger" role="alert" data-testid="access-lost">
              <span><strong>Acceso a la empresa activa no disponible.</strong> Fue revocada, suspendida o está inactiva. Selecciona otra empresa o contacta al administrador.</span>
            </div>
          }
          @if (!context.hasOrganizations()) {
            <div class="alert alert-warning" role="status" data-testid="no-orgs">
              <span><strong>No perteneces a ninguna empresa.</strong> Solicita una invitación para operar con datos de una empresa.</span>
            </div>
          }
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class ShellComponent {
  private readonly access = inject(AccessPolicy);
  private readonly router = inject(Router);
  protected readonly context = inject(OrganizationContext);
  protected readonly home = inject(ShellActions);
  protected readonly logo = inject(OrganizationLogoStore);
  protected readonly help = HELP_ITEM;

  protected readonly collapsed = signal(false);
  private readonly root = inject(DOCUMENT).documentElement;
  protected readonly mobileOpen = signal(false);
  /** Vistas con tablas y tarjetas (`data: { wide: true }` en la ruta) usan más ancho del área de contenido. */
  protected readonly wide = signal(false);
  /** Vistas que caben en una pantalla sin scroll de página (`data: { fit: true }` en la ruta). */
  protected readonly fit = signal(false);
  protected readonly roleText = computed(() => {
    const roles = this.context.activeMembership()?.roles ?? [];

    return roles.map((role) => roleLabel(role.code)).join(' · ') || 'Sin rol';
  });

  /** Los avisos de vehículos son para quien decide sobre ellos o sube las cargas; sin empresa activa no hay avisos ni peticiones. */
  protected readonly hasNotifications = computed(() => !!this.context.activeOrganizationId() && this.access.canAny(['vehicles:manage', 'imports:create']));

  private readonly bi = inject(BiAvailabilityStore);
  private readonly visible = computed(() => NAV_ITEMS.filter((item) => this.access.canAny(item.requires) && (item.when !== 'bi-dashboards' || this.bi.available())));
  /** Solo los grupos con alguna opción visible para la persona (permisos). */
  protected readonly groups = computed(() =>
    NAV_GROUPS.map((group) => {
      const items = this.visible().filter((item) => item.group === group.id);

      // Un grupo de una sola opción no se pliega: ocultar un único enlace no ahorra espacio y esconde el destino.
      return { ...group, items, collapsible: items.length > 1 };
    }).filter((group) => group.items.length > 0),
  );

  private readonly session = inject(SessionStore);
  private readonly url = signal(this.router.url);
  /**
   * Preferencia explícita de la persona: ids de categorías plegadas (se guarda por usuario en este navegador). `null` = sin preferencia:
   * por defecto parte abierta la categoría de la ruta activa y, salvo que esa sea otra categoría plegable, «Datos operativos» (el trabajo diario); el resto, plegadas, para que el menú quepa sin scroll interno.
   */
  private readonly folded = signal<ReadonlySet<string> | null>(this.loadFolded());
  /** Grupo de la ruta anterior: con preferencia explícita, solo se despliega solo al ENTRAR en él, así se puede plegar estando dentro. */
  private lastGroup: string | null = null;
  private readonly activeGroup = computed(() => this.groupOfUrl());
  private readonly autoFit = inject(NAV_AUTO_FIT);
  private readonly navEl = viewChild<ElementRef<HTMLElement>>('nav');
  /**
   * Categorías que se pliegan solas porque el menú no cabe en el alto de la ventana (el menú nunca hace scroll): se pliegan de abajo hacia arriba,
   * sin tocar la categoría de la ruta activa ni la que la persona acaba de abrir. No es una preferencia (no se guarda): al ganar alto se vuelven a abrir.
   */
  private readonly autoFolded = signal<ReadonlySet<string>>(new Set());
  private lastToggled: string | null = null;

  /** `true` si la ruta activa está en otra categoría plegable distinta de «Datos operativos»: por defecto no se abren dos categorías grandes a la vez. */
  private readonly otherGroupActive = computed(() => {
    const id = this.activeGroup();

    return id !== null && id !== 'data' && (this.groups().find((group) => group.id === id)?.collapsible ?? false);
  });

  /** Con el menú reducido a iconos no hay categorías que plegar: se muestran todas las opciones. */
  protected isOpen(group: { id: NavGroupId; collapsible: boolean }): boolean {
    if (this.collapsed() || !group.collapsible) return true;

    return !this.autoFolded().has(group.id) && this.preferredOpen(group);
  }

  /** Estado según la preferencia (o el valor por defecto), sin contar los plegados automáticos por falta de alto. */
  private preferredOpen(group: { id: NavGroupId }): boolean {
    const folded = this.folded();

    return folded === null ? group.id === this.activeGroup() || (group.id === 'data' && !this.otherGroupActive()) : !folded.has(group.id);
  }

  protected toggle(id: NavGroupId): void {
    // Plegada solo por falta de alto aunque la preferencia la deja abierta: abrirla no cambia la preferencia.
    if (this.autoFolded().has(id) && this.preferredOpen({ id })) {
      this.lastToggled = id;
      this.autoFolded.update((set) => new Set([...set].filter((other) => other !== id)));

      return;
    }
    // La primera acción fija la preferencia a partir de lo que la persona está viendo ahora.
    const current = this.folded() ?? new Set(this.groups().filter((group) => group.collapsible && !this.preferredOpen(group)).map((group) => group.id));
    const next = new Set(current);

    if (!next.delete(id)) next.add(id);
    this.lastToggled = id;
    this.autoFolded.update((set) => new Set([...set].filter((other) => other !== id)));
    this.folded.set(next);
    this.saveFolded();
  }

  private groupOfUrl(): NavGroupId | null {
    const url = this.url().split(/[?#]/)[0];

    return this.groups().find((group) => group.items.some((item) => url === item.path || url.startsWith(`${item.path}/`)))?.id ?? null;
  }

  private syncFolding(): void {
    const current = this.activeGroup();
    const folded = this.folded();

    if (folded !== null && current !== null && current !== this.lastGroup && folded.has(current)) {
      this.folded.set(new Set([...folded].filter((id) => id !== current)));
      this.saveFolded();
    }
    this.lastGroup = current;
  }

  private storageKey(): string {
    return `logyco2.nav-folded.${this.session.user()?.id ?? 'anon'}`;
  }

  /** `null` si no hay preferencia guardada (o no se puede leer). Formato: lista JSON de ids plegados; el valor antiguo es el mismo y cuenta como preferencia explícita. */
  private loadFolded(): ReadonlySet<string> | null {
    try {
      const stored = localStorage.getItem(this.storageKey());
      if (stored === null) return null;
      const raw = JSON.parse(stored) as unknown;

      // Se descartan ids que ya no existen (p. ej. categorías retiradas del menú en versiones anteriores).
      return Array.isArray(raw) ? new Set(raw.filter((id): id is string => typeof id === 'string' && NAV_GROUPS.some((group) => group.id === id))) : null;
    } catch {
      return null;
    }
  }

  private saveFolded(): void {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify([...(this.folded() ?? [])]));
    } catch {
      /* sin almacenamiento disponible: el menú funciona igual, solo no recuerda el estado */
    }
  }

  constructor() {
    // Los diálogos se centran en el área de contenido: se les descuenta el ancho de la barra lateral (ver `--dlg-left` en styles.scss).
    effect(() => this.root.style.setProperty('--dlg-left', this.collapsed() ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)'));
    inject(DestroyRef).onDestroy(() => this.root.style.removeProperty('--dlg-left'));
    this.syncFolding();
    this.wide.set(this.deepestData('wide') === true);
    this.fit.set(this.deepestData('fit') === true);
    this.fitNavigation();
    reloadOnContextChange(() => {
      this.home.load();
      this.logo.load();
      this.bi.load();
    });
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.mobileOpen.set(false);
        this.url.set(this.router.url);
        this.syncFolding();
        this.wide.set(this.deepestData('wide') === true);
        this.fit.set(this.deepestData('fit') === true);
      });
  }

  /** Si el menú desborda su alto, pliega la última categoría abierta que se pueda plegar; al cambiar el alto disponible se recalcula desde cero. */
  private fitNavigation(): void {
    afterEveryRender(() => {
      const nav = this.navEl()?.nativeElement;
      if (!this.autoFit || !nav || this.collapsed() || nav.scrollHeight <= nav.clientHeight + 1) return;
      const candidate = [...this.groups()].reverse().find((group) => group.collapsible && group.id !== this.activeGroup() && group.id !== this.lastToggled && this.isOpen(group));

      if (candidate) this.autoFolded.update((set) => new Set([...set, candidate.id]));
    });
    effect((onCleanup) => {
      const nav = this.navEl()?.nativeElement;
      if (!nav || typeof ResizeObserver === 'undefined') return;
      let height = nav.clientHeight;
      const observer = new ResizeObserver(() => {
        if (nav.clientHeight !== height) {
          height = nav.clientHeight;
          this.lastToggled = null;
          this.autoFolded.set(new Set());
        }
      });

      observer.observe(nav);
      onCleanup(() => observer.disconnect());
    });
  }

  private deepestData(key: string): unknown {
    let route = this.router.routerState.snapshot.root;
    let value: unknown;
    while (route) {
      if (key in route.data) value = route.data[key];
      route = route.firstChild as typeof route;
    }

    return value;
  }
}
