import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SessionStore } from '../../core/auth/session.store';
import { PaletteName, ThemePreference, ThemeService } from '../../core/preferences/theme.service';
import { OrganizationContext } from '../../core/org/organization-context';
import { OrganizationLogoStore } from '../../core/org/logo.store';
import { AccessPolicy } from '../../core/auth/access-policy';
import { EfficiencySettingsComponent } from '../vehicles/efficiency-settings.component';
import { CompanyPlaceChoicesComponent } from './company-place-choices.component';
import { hueOf, initialsOf } from '../../shared/ui/avatar';
import { roleLabel } from '../../shared/ui/labels';
import { PageHeroComponent } from '../../shared/ui/page-hero.component';

type TabId = 'account' | 'look' | 'import' | 'places';

const TABS: readonly { readonly id: TabId; readonly label: string }[] = [
  { id: 'account', label: 'Cuenta' },
  { id: 'look', label: 'Apariencia' },
  { id: 'import', label: 'Importación' },
  { id: 'places', label: 'Lugares de tu empresa' },
];

@Component({
  selector: 'app-settings',
  imports: [DatePipe, RouterLink, EfficiencySettingsComponent, CompanyPlaceChoicesComponent, PageHeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .tabs { display: flex; flex-wrap: wrap; gap: 4px 32px; padding: 0 4px; border-bottom: 1px solid var(--c-bd); overflow: visible; }
      .tab { all: unset; box-sizing: border-box; cursor: pointer; padding: 8px 2px; color: var(--c-text2); font-weight: 600; font-size: 0.96rem; border-bottom: 3px solid transparent; margin-bottom: -1px; transition: color 0.15s, border-color 0.15s; }
      .tab:hover { color: var(--c-head); border-bottom-color: var(--c-bd); }
      .tab:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 6px; }
      .tab[aria-selected='true'] { color: var(--c-accent); border-bottom-color: var(--c-primary); }
      .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
      .solo { grid-template-columns: minmax(0, 640px); }
      .solo.wide { grid-template-columns: minmax(0, 860px); }
      .who { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
      .co-logo { width: 52px; height: 52px; border-radius: 12px; display: grid; place-items: center; flex: none; background: var(--c-ok-soft); color: var(--c-accent); font-weight: 800; font-size: 1.05rem; overflow: hidden; }
      .co-logo.has-logo { background: var(--c-sf); border: 1px solid var(--c-bd); padding: 4px; }
      .co-logo img { width: 100%; height: 100%; object-fit: contain; }
      .who-avatar { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-weight: 800; font-size: 1.1rem; flex: none; }
      .who-name { font-weight: 700; color: var(--c-head); overflow-wrap: anywhere; }
      .who-mail { color: var(--c-mu); font-size: 0.86rem; overflow-wrap: anywhere; }
      .chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .themes { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin: 12px 0 0; padding: 0; border: 0; min-width: 0; }
      .themes legend { padding: 0; font-weight: 600; color: var(--c-mu); font-size: 0.84rem; }
      .theme-opt { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: var(--radius); cursor: pointer; background: var(--c-sf); }
      .theme-opt input { position: absolute; opacity: 0; inset: 0; cursor: pointer; }
      .theme-opt:has(input:checked) { border-color: var(--c-primary); box-shadow: 0 0 0 1px var(--c-primary); background: var(--c-s2); }
      .theme-opt:has(input:focus-visible) { outline: 2px solid var(--c-focus); outline-offset: 2px; }
      .theme-opt strong { color: var(--c-head); }
      .theme-opt small { color: var(--c-mu); }
      .toggle { display: flex; align-items: center; gap: 10px; margin-top: 14px; cursor: pointer; }
      .hint.tight { margin-top: 4px; }
      .hint { color: var(--c-mu); font-size: 0.84rem; margin: 10px 0 0; }
      @media (max-width: 900px) { .grid, .solo, .solo.wide { grid-template-columns: 1fr; } }
    `,
  ],
  template: `
    <div class="page">
      <app-page-hero title="Configuración" [subtitle]="platform ? 'Tu cuenta y tu sesión en la consola de plataforma.' : 'Tu cuenta, tu empresa y la apariencia.'" [dense]="true" [art]="false" />

      @if (visibleTabs().length > 1) {
        <div class="tabs" role="tablist" aria-label="Secciones de configuración">
          @for (t of visibleTabs(); track t.id) {
            <button type="button" class="tab" role="tab" [id]="'tab-' + t.id" [attr.aria-selected]="tab() === t.id" [attr.aria-controls]="'panel-' + t.id" [attr.tabindex]="tab() === t.id ? 0 : -1" [attr.data-testid]="'tab-' + t.id" (click)="tab.set(t.id)" (keydown)="onTabKey($event)">{{ t.label }}</button>
          }
        </div>
      }

      @switch (tab()) {
        @case ('account') {
          <div class="grid" [class.solo]="platform" role="tabpanel" id="panel-account" aria-labelledby="tab-account">
            <section class="card" aria-labelledby="prof">
              <h2 id="prof">Mi cuenta</h2>
              <div class="who">
                <span class="who-avatar" aria-hidden="true" [style.background]="'hsl(' + hue() + ' 45% 38%)'">{{ initials() }}</span>
                <div>
                  <div class="who-name">{{ session.user()?.fullName }}</div>
                  <div class="who-mail">{{ session.user()?.email }}</div>
                </div>
              </div>
              <dl class="facts">
                <dt>Estado</dt>
                <dd><span class="badge" [class.badge-success]="session.user()?.isActive">{{ session.user()?.isActive ? 'Activo' : 'Inactivo' }}</span></dd>
                @if (globalRoles().length > 0) {
                  <dt>Roles globales</dt>
                  <dd>
                    <span class="chips" data-testid="global-roles">
                      @for (r of globalRoles(); track r.code) { <span class="badge">{{ roleName(r.code) }}</span> }
                    </span>
                  </dd>
                  <dt>Sesión</dt>
                  <dd data-testid="session-expiry">
                    @if (session.expiresAt(); as exp) { Vence el {{ exp | date: 'd MMM y, h:mm a' : 'America/Bogota' }} (hora de Bogotá) } @else { Activa }
                  </dd>
                }
              </dl>
              <p class="hint" data-testid="session-note" [attr.title]="expiryTitle()">Se mantiene al recargar y en otras pestañas. Termina al vencer o al cerrar sesión.</p>
            </section>

            @if (!platform) {
              <section class="card" aria-labelledby="company">
                <h2 id="company">Mi empresa</h2>
                @if (context.activeMembership(); as m) {
                  <div class="who" data-testid="my-company">
                    <span class="co-logo" [class.has-logo]="logo.url()" aria-hidden="true">@if (logo.url(); as src) { <img [src]="src" alt="" /> } @else { {{ companyInitials() }} }</span>
                    <div>
                      <div class="who-name">{{ m.organization.name }}</div>
                      <div class="who-mail">Empresa activa en LoGyCO₂</div>
                    </div>
                  </div>
                  <dl class="facts">
                    <dt>Tu rol</dt>
                    <dd data-testid="my-roles"><span class="chips">@for (r of m.roles; track r.code) { <span class="badge">{{ roleName(r.code) }}</span> } @empty { <span class="muted">Sin roles</span> }</span></dd>
                    <dt>Acceso</dt>
                    <dd><span class="badge badge-success">Activo</span></dd>
                  </dl>
                  @if (access.can('organizations:read')) { <a class="btn btn-secondary btn-sm" routerLink="/mi-empresa" data-testid="to-company">Ver datos de mi empresa</a> }
                } @else {
                  <p class="muted" data-testid="no-company">No perteneces a ninguna empresa. Solicita una invitación para operar con datos de una empresa.</p>
                }
              </section>
            }
          </div>
        }

        @case ('look') {
          <div class="grid" role="tabpanel" id="panel-look" aria-labelledby="tab-look">
            <section class="card" aria-labelledby="look">
              <h2 id="look">Apariencia</h2>
              <fieldset class="themes" role="radiogroup" aria-labelledby="theme-legend">
                <legend id="theme-legend">Tema</legend>
                @for (t of themes; track t.value) {
                  <label class="theme-opt">
                    <input type="radio" name="theme" [value]="t.value" [checked]="theme.preference() === t.value" (change)="theme.setTheme(t.value)" />
                    <strong>{{ t.label }}</strong>
                    <small>{{ t.hint }}</small>
                  </label>
                }
              </fieldset>
              <label class="toggle">
                <input type="checkbox" data-testid="reduce-motion" [checked]="theme.reducedMotion()" (change)="theme.setReducedMotion($any($event.target).checked)" />
                <span>Reducir animaciones</span>
              </label>
            </section>
            <section class="card" aria-labelledby="palette-title">
              <h2 id="palette-title">Colores</h2>
              <fieldset class="themes" data-testid="palette-options" role="radiogroup" aria-labelledby="palette-legend">
                <legend id="palette-legend">Paleta de colores</legend>
                @for (p of palettes; track p.value) {
                  <label class="theme-opt">
                    <input type="radio" name="palette" [value]="p.value" [checked]="theme.palette() === p.value" (change)="theme.setPalette(p.value)" />
                    <strong>{{ p.label }}</strong>
                    <small>{{ p.hint }}</small>
                  </label>
                }
              </fieldset>
              <p class="hint">Tema y paleta se recuerdan en este navegador. «Automático» sigue el modo claro u oscuro de tu equipo.</p>
            </section>
          </div>
        }

        @case ('import') {
          <div class="grid solo" role="tabpanel" id="panel-import" aria-labelledby="tab-import">
            <section class="card" aria-labelledby="imp-set" data-testid="import-settings">
              <h2 id="imp-set">Importación de cargas</h2>
              <p class="hint tight">Cómo se tratan el rendimiento de los vehículos y la carga en kilogramos al subir un archivo a tu empresa.</p>
              <app-efficiency-settings />
            </section>
          </div>
        }

        @case ('places') {
          <div class="grid solo wide" role="tabpanel" id="panel-places" aria-labelledby="tab-places">
            <section class="card" aria-labelledby="places-set" data-testid="place-choices-card">
              <h2 id="places-set">Lugares de tu empresa</h2>
              <p class="hint tight">Cuando un texto de lugar de tus archivos puede ser más de un municipio, tú eliges cuál es. Aquí ves lo elegido y puedes quitar una selección.</p>
              <app-company-place-choices />
            </section>
          </div>
        }
      }
    </div>
  `,
})
export class SettingsComponent {
  protected readonly session = inject(SessionStore);
  protected readonly context = inject(OrganizationContext);
  protected readonly theme = inject(ThemeService);
  protected readonly logo = inject(OrganizationLogoStore);
  protected readonly access = inject(AccessPolicy);
  protected readonly themes: readonly { value: ThemePreference; label: string; hint: string }[] = [
    { value: 'light', label: 'Claro', hint: 'Fondo claro' },
    { value: 'dark', label: 'Oscuro', hint: 'Menos brillo' },
    { value: 'system', label: 'Automático', hint: 'Como tu equipo' },
  ];
  protected readonly palettes: readonly { value: PaletteName; label: string; hint: string }[] = [
    { value: 'brand', label: 'Marca LOGYCA', hint: 'Naranja, aguamarina y gris' },
    { value: 'classic', label: 'Clásica', hint: 'Verde y petróleo originales' },
  ];
  protected readonly tab = signal<TabId>('account');
  /** Apariencia siempre; Importación con `vehicles:read` y Lugares con `imports:create`; en la consola de plataforma solo cuenta y apariencia. */
  protected readonly visibleTabs = computed(() =>
    TABS.filter((t) => (t.id === 'import' ? !this.platform && this.access.can('vehicles:read') : t.id === 'places' ? !this.platform && this.access.can('imports:create') : true)),
  );
  /** Los roles globales y el vencimiento de la sesión solo importan a quien administra la plataforma. */
  protected readonly globalRoles = computed(() => this.session.user()?.globalRoles ?? []);
  protected readonly expiryTitle = computed(() => {
    const exp = this.session.expiresAt();

    return exp ? `Tu sesión vence el ${new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' }).format(exp)} (hora de Bogotá).` : null;
  });
  /** En la consola de plataforma solo aplica la cuenta: el superadministrador no pertenece a ninguna empresa. */
  protected readonly platform = inject(ActivatedRoute).snapshot.data['platform'] === true;
  protected readonly initials = computed(() => initialsOf(this.session.user()?.fullName ?? '?'));
  protected readonly companyInitials = computed(() => initialsOf(this.context.activeMembership()?.organization.name ?? '?'));
  protected readonly hue = computed(() => hueOf(this.session.user()?.fullName ?? ''));

  protected onTabKey(event: KeyboardEvent): void {
    const tabs = this.visibleTabs();
    const index = tabs.findIndex((t) => t.id === this.tab());
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : -1;

    if (target < 0) return;

    event.preventDefault();
    this.tab.set(tabs[target].id);
    queueMicrotask(() => document.getElementById(`tab-${tabs[target].id}`)?.focus());
  }

  protected roleName(code: string): string {
    return roleLabel(code);
  }

}
