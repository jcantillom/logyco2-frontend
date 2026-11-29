import { TestBed } from '@angular/core/testing';
import { PlanWizardLauncher } from './reduction.wizard';

describe('PlanWizardLauncher (enlace con el asistente de creación)', () => {
  let launcher: PlanWizardLauncher;

  beforeEach(() => {
    launcher = TestBed.inject(PlanWizardLauncher);
  });

  it('no hay solicitud abierta hasta que alguien la pide', () => {
    expect(launcher.current()).toBeNull();
  });

  it('request() abre una solicitud con el año base propuesto; sin año, deja que el asistente lo elija', () => {
    launcher.request(2025);
    expect(launcher.current()).toEqual({ baselineYear: 2025 });

    launcher.request();
    expect(launcher.current()).toEqual({ baselineYear: null });
  });

  it('dismiss() la cierra', () => {
    launcher.request(2025);
    launcher.dismiss();

    expect(launcher.current()).toBeNull();
  });
});
