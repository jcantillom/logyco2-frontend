import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TabItem, TabStripComponent } from './tab-strip.component';

const TABS: readonly TabItem[] = [
  { id: 'a', label: 'Total nacional' },
  { id: 'b', label: 'Combustibles' },
  { id: 'c', label: 'Mantenimiento y repuestos' },
];

@Component({
  imports: [TabStripComponent],
  template: `<div [style.width.px]="width()"><app-tab-strip [tabs]="tabs" [selected]="selected()" ariaLabel="Grupo" idBase="t" (selectedChange)="selected.set($event)" /></div>`,
})
class HostComponent {
  readonly tabs = TABS;
  readonly selected = signal('a');
  readonly width = signal(900);
}

describe('TabStripComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const tabs = (): HTMLButtonElement[] => Array.from(el().querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const key = (name: string): void => {
    (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(el());
    fixture.detectChanges();
    await fixture.whenStable();
  });
  afterEach(() => el().remove());

  it('es un tablist con una pestaña por elemento, solo la activa tabulable y ids enlazados al panel', () => {
    expect(el().querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe('Grupo');
    expect(tabs().map((t) => t.textContent)).toEqual(['Total nacional', 'Combustibles', 'Mantenimiento y repuestos']);
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs()[1].id).toBe('t-tab-b');
    expect(tabs()[1].getAttribute('aria-controls')).toBe('t-panel');
  });

  it('el clic selecciona', () => {
    tabs()[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selected()).toBe('b');
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
  });

  it('flechas, Inicio y Fin mueven la selección y el foco (con vuelta al extremo)', async () => {
    tabs()[0].focus();
    key('ArrowRight');
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toBe('b');
    expect(document.activeElement).toBe(tabs()[1]);

    key('End');
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toBe('c');
    key('ArrowRight');
    expect(fixture.componentInstance.selected()).toBe('a');
    key('ArrowLeft');
    expect(fixture.componentInstance.selected()).toBe('c');
    key('Home');
    expect(fixture.componentInstance.selected()).toBe('a');
  });

  it('en un contenedor angosto la franja se sustituye por un selector nativo con el mismo rótulo, sin recortar', () => {
    const strip = el().querySelector<HTMLElement>('.strip')!;
    const pick = el().querySelector<HTMLSelectElement>('select')!;

    expect(getComputedStyle(strip).display).toBe('flex');
    expect(getComputedStyle(pick).display).toBe('none');

    fixture.componentInstance.width.set(420);
    fixture.detectChanges();

    expect(getComputedStyle(strip).display).toBe('none');
    expect(getComputedStyle(pick).display).toBe('block');
    expect(pick.getAttribute('aria-label')).toBe('Grupo');
    expect(pick.value).toBe('a');

    pick.value = 'c';
    pick.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toBe('c');
  });

  it('en un contenedor ancho los rótulos pasan a otra línea en vez de recortarse', () => {
    fixture.componentInstance.width.set(560);
    fixture.detectChanges();
    const strip = el().querySelector<HTMLElement>('.strip')!;

    expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth);
  });
});
