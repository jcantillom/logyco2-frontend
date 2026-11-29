import { routes } from '../../app.routes';
import { NAV_ITEMS } from '../../shared/layouts/nav-items';
import { REDUCTION_TABS } from './reduction.tabs';

describe('Plan de reducción: ruta y menú', () => {
  const shell = routes.flatMap((r) => r.children ?? []).flatMap((r) => [r, ...(r.children ?? [])]);

  it('/reduccion es una pantalla real: carga perezosa, guard de permiso, ancha y de una sola vista (fit)', () => {
    const route = shell.find((r) => r.path === 'reduccion');

    expect(route?.loadComponent).toBeDefined();
    expect(route?.canActivate?.length).toBe(1);
    expect(route?.data?.['fit']).toBeTrue();
    expect(route?.data?.['wide']).toBeTrue();
    expect(route?.data?.['breadcrumb']).toBe('Plan de reducción');
  });

  it('el ítem «Plan de reducción» ya no es «Próximamente», se pide con reduction_plans:read y conserva su lugar en Huella de carbono', () => {
    const item = NAV_ITEMS.find((i) => i.path === '/reduccion');
    const carbon = NAV_ITEMS.filter((i) => i.group === 'carbon').map((i) => i.label);

    expect([item?.requires, item?.soon]).toEqual([['reduction_plans:read'], false]);
    expect(carbon.indexOf('Plan de reducción')).toBe(carbon.indexOf('Cálculo de emisiones') + 1);
  });

  it('las secciones se registran con un id único y su rótulo; el contenedor no conoce ninguna en particular', () => {
    const ids = REDUCTION_TABS.map((t) => t.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z]+$/.test(id))).toBeTrue(); // viajan en la URL como ?tab=<id>
    expect(REDUCTION_TABS.every((t) => t.label.length > 0 && !!t.component)).toBeTrue();
  });

  it('las pestañas registradas siguen el orden del módulo (Resumen, Trayectoria, Iniciativas, Escenarios, Seguimiento, Metodología) y Metodología cierra la lista', () => {
    const order = ['Resumen', 'Trayectoria', 'Iniciativas', 'Escenarios', 'Seguimiento', 'Metodología'];
    const registered = REDUCTION_TABS.map((t) => t.label);
    const positions = registered.map((label) => order.indexOf(label));

    expect(positions.every((p) => p >= 0)).toBeTrue();
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(registered[registered.length - 1]).toBe('Metodología');
  });
});
