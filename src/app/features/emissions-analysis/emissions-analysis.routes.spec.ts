import { routes } from '../../app.routes';
import { NAV_ITEMS } from '../../shared/layouts/nav-items';

describe('Análisis de emisiones: ruta y menú', () => {
  const shell = routes.flatMap((r) => r.children ?? []).flatMap((r) => [r, ...(r.children ?? [])]);

  it('/analisis-emisiones es la pantalla real: carga perezosa, guard de permiso, ancha y de una sola vista (fit)', () => {
    const route = shell.find((r) => r.path === 'analisis-emisiones');

    expect(route?.loadComponent).toBeDefined();
    expect(route?.canActivate?.length).toBe(1);
    expect(route?.data?.['fit']).toBeTrue();
    expect(route?.data?.['wide']).toBeTrue();
    expect(route?.data?.['breadcrumb']).toBe('Análisis de emisiones');
  });

  it('ya no hay una pantalla «Próximamente» para el análisis: el enlace anterior redirige a la real', () => {
    const old = shell.find((r) => r.path === 'analisis');

    expect(old?.loadComponent).toBeUndefined();
    expect(old?.redirectTo).toBe('analisis-emisiones');
  });

  it('el ítem «Análisis de emisiones» deja de ser «Próximamente», se pide con indicators:read y conserva su lugar (bajo Mis emisiones) y su ícono', () => {
    const item = NAV_ITEMS.find((i) => i.label === 'Análisis de emisiones');
    const carbon = NAV_ITEMS.filter((i) => i.group === 'carbon').map((i) => i.label);

    expect([item?.path, item?.requires, item?.soon, item?.group]).toEqual(['/analisis-emisiones', ['indicators:read'], false, 'carbon']);
    expect(item?.icon).toBe('M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6M20 16v-9');
    expect(carbon.indexOf('Análisis de emisiones')).toBe(carbon.indexOf('Mis emisiones') + 1);
  });

  it('el permiso del ítem coincide con el del guard de la ruta de Mis emisiones (mismos roles)', () => {
    const mine = NAV_ITEMS.find((i) => i.path === '/emisiones');
    const analysis = NAV_ITEMS.find((i) => i.path === '/analisis-emisiones');

    expect(analysis?.requires).toEqual(mine?.requires);
  });
});
