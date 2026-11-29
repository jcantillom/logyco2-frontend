import { heightBelow, watchFit } from './fit-height';

describe('fit-height', () => {
  let frame: HTMLElement;
  let anchor: HTMLElement;

  function mount(mainStyle: string): void {
    frame = document.createElement('main');
    frame.style.cssText = `position: fixed; left: 0; top: 0; width: 400px; box-sizing: border-box; ${mainStyle}`;
    frame.innerHTML = '<div style="height: 100px"></div><div id="anchor" style="height: 0"></div><div style="height: 900px"></div>';
    document.body.appendChild(frame);
    anchor = frame.querySelector<HTMLElement>('#anchor')!;
  }

  afterEach(() => frame?.remove());

  it('con un `main` que se desplaza solo devuelve el alto hasta su borde útil, sin contar el relleno inferior', () => {
    mount('height: 500px; padding-bottom: 16px; overflow-y: auto;');

    expect(heightBelow(anchor)).toBe(500 - 16 - 100);
  });

  it('no cambia al desplazar el contenido', () => {
    mount('height: 500px; padding-bottom: 16px; overflow-y: auto;');
    frame.scrollTop = 60;

    expect(heightBelow(anchor)).toBe(500 - 16 - 100);
  });

  it('sin scroll propio (ventana baja, página que se desplaza) no hay nada que medir', () => {
    mount('height: auto;');

    expect(heightBelow(anchor)).toBeNull();
  });

  it('sin `main` tampoco', () => {
    const lone = document.createElement('div');

    document.body.appendChild(lone);
    expect(heightBelow(lone)).toBeNull();
    lone.remove();
  });

  it('watchFit mide al empezar y vuelve a medir cuando cambia el tamaño del área', async () => {
    mount('height: 500px; padding-bottom: 16px; overflow-y: auto;');
    const seen: (number | null)[] = [];
    const stop = watchFit(frame, anchor, [], (v) => seen.push(v));

    expect(seen).toEqual([384]);
    frame.style.height = '600px';
    await new Promise((resolve) => setTimeout(resolve, 60));
    stop();

    expect(seen[seen.length - 1]).toBe(484);
  });
});
