import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes, UrlTree } from '@angular/router';
import { routes } from './app.routes';

describe('rutas: /calidad ya no es un módulo', () => {
  const calidad = (): Routes[number] => routes.find((r) => r.path === '')!.children!.find((r) => r.path === 'calidad')!;
  const run = (queryParams: Record<string, string>): string => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });

    return TestBed.inject(Router).serializeUrl(TestBed.runInInjectionContext(() => (calidad().redirectTo as (data: { queryParams: Record<string, string> }) => UrlTree)({ queryParams })));
  };

  afterEach(() => TestBed.resetTestingModule());

  it('no tiene componente, guardia ni título: solo redirige', () => {
    expect(calidad().loadComponent).toBeUndefined();
    expect(calidad().component).toBeUndefined();
    expect(calidad().data).toBeUndefined();
    expect(typeof calidad().redirectTo).toBe('function');
  });

  it('/calidad lleva a /cargas con la revisión de viajes por confirmar abierta', () => {
    expect(run({})).toBe('/cargas?revisar=duplicados');
  });

  it('/calidad?import_file_id=… conserva solo el id de la carga', () => {
    expect(run({ import_file_id: 'imp-1', otro: 'x' })).toBe('/cargas?revisar=duplicados&import_file_id=imp-1');
  });

  it('/calidad?tab=compartidas (el aviso viejo de la campana) lleva a Mi empresa › Empresas vinculadas › Operaciones compartidas', () => {
    expect(run({ tab: 'compartidas', import_file_id: 'imp-1' })).toBe('/mi-empresa?tab=links&sub=compartidas');
  });

  it('/calidad?tab=automaticos y cualquier otra pestaña vieja caen en /cargas', () => {
    expect(run({ tab: 'automaticos' })).toBe('/cargas?revisar=duplicados');
  });
});
