import { describe, expect, it } from 'vitest';
import { SKY_SHADERS, planCard, planGrid } from './skyScene';

const SIZES: [number, number][] = [[320, 560], [390, 700], [768, 900], [1024, 640], [1366, 650], [1440, 800], [1920, 900], [2560, 1300]];

describe('sky layout', () => {
  it.each(SIZES)('keeps the card, the ring and the grid lines aligned at %ix%i', (W, H) => {
    for (const naturalH of [260, 330, 400]) {
      const g = planGrid(W);
      const L = planCard(W, H, g, naturalH);
      const [x0, y0, x1, y1] = L.ring;
      // every ring edge sits on a grid line
      for (const [v, o] of [[x0, L.OX], [x1, L.OX], [y0, L.OY], [y1, L.OY]] as const) {
        const cells = (v - o) / g.G;
        expect(Math.abs(cells - Math.round(cells))).toBeLessThan(1e-6);
      }
      // ring is centred and spans whole cells
      expect(x0 + x1).toBeCloseTo(W, 6);
      expect(y0 + y1).toBeCloseTo(H, 6);
      expect((x1 - x0) / g.G).toBe(g.nx);
      expect((y1 - y0) / g.G).toBe(L.ny);
      // the card always fits inside the ring with at least a 0.45-cell margin (ring never collapses)
      expect(L.left - x0).toBeGreaterThanOrEqual(g.G * 0.45 - 1);
      expect(y1 - (L.top + L.ch)).toBeGreaterThanOrEqual(g.G * 0.45 - 1);
      expect(L.ch).toBeGreaterThanOrEqual(naturalH);
      expect(Number.isInteger(g.cw) && Number.isInteger(L.left) && Number.isInteger(L.top)).toBe(true);
    }
  });

  it('never produces a card wider than the screen', () => {
    for (const [W] of SIZES) {
      const g = planGrid(W);
      expect(g.nx * g.G).toBeLessThanOrEqual(W);
      expect(g.cw).toBeGreaterThan(200);
    }
  });
});

describe('sky shaders', () => {
  it('declare the uniforms the engine sets', () => {
    for (const u of ['R', 'S', 'D', 'T', 'Z', 'Y']) expect(SKY_SHADERS.FS_CLOUD).toMatch(new RegExp(`\\b${u}\\b`));
    for (const u of ['U', 'R', 'O', 'C', 'B', 'D', 'G', 'RG']) expect(SKY_SHADERS.FS_COMPOSE).toMatch(new RegExp(`\\b${u}\\b`));
  });
});
