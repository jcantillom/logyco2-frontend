import { BiToken } from '../../domain/models/analytics-bi';
import { FRAME_FLOOR_PX, dateTimeText, feedBaseUrl, feedState, frameHeight, freshnessText, lastPulled } from './analytics-bi.view';
import { heightBelow } from '../../shared/ui/fit-height';

const token = (overrides: Partial<BiToken> = {}): BiToken => ({
  id: 't', name: 'n', prefix: 'lgc_bi_AbCdEfGh', createdAt: '2026-11-01T00:00:00Z', expiresAt: '2027-11-01T00:00:00Z', lastUsedAt: null, useCount: 0, revokedAt: null, status: 'active', createdByName: null, ...overrides,
});

describe('frameHeight', () => {
  it('con medida usa el alto medido (el marco llena lo que queda)', () => {
    expect(frameHeight(512, 800, 120)).toBe(512);
    expect(frameHeight(512.9, 800, 120)).toBe(512);
  });

  it('sin medida usa lo que queda de la ventana desde el borde del marco, con el mínimo como piso', () => {
    expect(frameHeight(null, 800, 140)).toBe(800 - 140 - 16);
    expect(frameHeight(null, 400, 300)).toBe(FRAME_FLOOR_PX);
  });

  it('si innerHeight no es un número (ausente, NaN, texto) queda el mínimo', () => {
    for (const bad of [undefined, null, NaN, Infinity, '800', {}]) expect(frameHeight(null, bad, 100)).withContext(String(bad)).toBe(FRAME_FLOOR_PX);
    expect(frameHeight(null, 800, NaN)).toBe(FRAME_FLOOR_PX);
    expect(frameHeight(0, undefined, 0)).toBe(FRAME_FLOOR_PX);
  });

  describe('contra un marco real (ventanas de 700, 800, 1000 y 1200 px de alto), medido relativo al marco y no a la ventana de pruebas', () => {
    let frame: HTMLElement;

    afterEach(() => frame?.remove());

    for (const viewport of [700, 800, 1000, 1200]) {
      it(`${viewport} px: el marco más lo que va sobre él y bajo él caben exactamente en el área de contenido`, () => {
        frame = document.createElement('main');
        frame.style.cssText = `position: fixed; left: 0; top: 0; width: 600px; height: ${viewport}px; box-sizing: border-box; padding-bottom: 16px; overflow-y: auto;`;
        frame.innerHTML = '<div style="height: 130px"></div><div id="stage" style="height: 0"></div><div style="height: 28px"></div>';
        document.body.appendChild(frame);
        const stage = frame.querySelector<HTMLElement>('#stage')!;
        const below = heightBelow(stage)!;
        const height = frameHeight(below - 28, viewport, 130);

        expect(below).toBe(viewport - 16 - 130);
        expect(130 + height + 28 + 16).toBeLessThanOrEqual(Math.max(viewport, 130 + FRAME_FLOOR_PX + 28 + 16));
        expect(height).toBe(Math.max(FRAME_FLOOR_PX, viewport - 16 - 130 - 28));
      });
    }

    it('sin `main` que se desplace solo (null) usa la ventana inyectada', () => {
      frame = document.createElement('main');
      frame.innerHTML = '<div id="stage"></div>';
      document.body.appendChild(frame);

      expect(heightBelow(frame.querySelector<HTMLElement>('#stage')!)).toBeNull();
      expect(frameHeight(null, 900, 150)).toBe(900 - 150 - 16);
    });
  });
});

describe('feedBaseUrl', () => {
  const feed = { path: '/api/bi/v1/feed', baseUrl: null, maxPageSize: 50000, defaultPageSize: 10000, formats: ['csv', 'json'] };

  it('prefiere el origen público del servidor; si no, el de la API; si tampoco, el de la página', () => {
    expect(feedBaseUrl({ ...feed, baseUrl: 'https://api.publica.test/' }, 'https://otra.test', 'https://pagina.test')).toBe('https://api.publica.test/api/bi/v1/feed');
    expect(feedBaseUrl(feed, 'https://api.test/', 'https://pagina.test')).toBe('https://api.test/api/bi/v1/feed');
    expect(feedBaseUrl(feed, '', 'https://pagina.test')).toBe('https://pagina.test/api/bi/v1/feed');
    expect(feedBaseUrl({ ...feed, path: 'api/bi/v1/feed/' }, '', 'https://pagina.test')).toBe('https://pagina.test/api/bi/v1/feed');
  });
});

describe('estado de la conexión', () => {
  it('sin token activo, con token sin usar y con extracciones', () => {
    expect(feedState([])).toBe('no-token');
    expect(feedState([token({ status: 'revoked' }), token({ status: 'expired', lastUsedAt: '2026-11-02T00:00:00Z' })])).toBe('no-token');
    expect(feedState([token()])).toBe('waiting');
    expect(feedState([token(), token({ lastUsedAt: '2026-11-02T00:00:00Z' })])).toBe('pulling');
  });

  it('la última extracción es la más reciente de todos los tokens', () => {
    expect(lastPulled([token(), token({ lastUsedAt: '2026-11-02T00:00:00Z' }), token({ lastUsedAt: '2026-11-05T00:00:00Z' })])).toBe('2026-11-05T00:00:00Z');
    expect(lastPulled([token()])).toBeNull();
  });
});

describe('textos de fecha', () => {
  it('la frescura nombra la fecha en hora de Colombia y sin dato lo dice', () => {
    expect(freshnessText('2026-11-28T20:15:00Z')).toContain('Datos de la plataforma actualizados al');
    expect(freshnessText('2026-11-28T20:15:00Z')).toContain('2026');
    expect(freshnessText(null)).toBe('Aún no hay datos calculados en la plataforma');
    expect(dateTimeText(null)).toBe('—');
    expect(dateTimeText('no es fecha')).toBe('—');
  });
});
