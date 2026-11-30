import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { ToastHostComponent } from './toast-host.component';

describe('ToastHostComponent', () => {
  let fixture: ComponentFixture<ToastHostComponent>;
  let toasts: ToastService;
  const host = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('.host')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ToastHostComponent] });
    fixture = TestBed.createComponent(ToastHostComponent);
    toasts = TestBed.inject(ToastService);
    fixture.detectChanges();
  });

  it('es un popover manual: va en la capa superior y se ve encima de cualquier diálogo abierto', () => {
    expect(host().getAttribute('popover')).toBe('manual');
  });

  it('muestra el popover cuando hay un aviso y lo oculta cuando ya no hay ninguno', () => {
    expect(host().matches(':popover-open')).toBeFalse();

    toasts.error('No se pudo crear la empresa.');
    fixture.detectChanges();
    expect(host().matches(':popover-open')).toBeTrue();
    expect(host().textContent).toContain('No se pudo crear la empresa.');

    toasts.dismiss(toasts.toasts()[0].id);
    fixture.detectChanges();
    expect(host().matches(':popover-open')).toBeFalse();
  });
});
