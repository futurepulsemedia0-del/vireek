// Run: node --test scripts/brand/master-symbol.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MASTER_D, MASTER_RECTS } from './master-symbol.mjs';
import { PRODUCTS, raster, tileSvg } from './product-identity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

test('public SVGs carry the exact master outline', () => {
  for (const f of ['public/favicon.svg', 'public/brand/vireek-tile.svg', 'public/brand/vireek-lockup-horizontal-color.svg', 'public/brand/vireek-lockup-stacked-color.svg']) {
    assert.ok(read(f).includes(MASTER_D), f);
  }
});

test('React twin mark matches the master halves', () => {
  const src = read('src/components/brand/VireekMarkTwin.tsx');
  for (const half of MASTER_D.split('Z').filter(Boolean)) assert.ok(src.includes(`d="${half}Z"`), half);
});

test('rectangles cover exactly the outline area', () => {
  const area = MASTER_RECTS.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0);
  let shoelace = 0;
  for (const sub of MASTER_D.split('Z').filter(Boolean)) {
    const pts = [];
    let x = 0;
    let y = 0;
    for (const [, cmd, args] of sub.matchAll(/([MHV])([^MHV]+)/g)) {
      const v = args.trim().split(' ').map(Number);
      if (cmd === 'M') [x, y] = v;
      else if (cmd === 'H') x = v[0];
      else y = v[0];
      pts.push([x, y]);
    }
    let s = 0;
    pts.forEach(([x1, y1], i) => {
      const [x2, y2] = pts[(i + 1) % pts.length];
      s += x1 * y2 - x2 * y1;
    });
    shoelace += Math.abs(s) / 2;
  }
  assert.equal(area, shoelace);
});

test('only developer, internal and test-data hosts differ, same geometry, AA contrast', () => {
  assert.deepEqual(Object.keys(PRODUCTS).sort(), ['api', 'hooks', 'mcp', 'one', 'platform', 'sandbox', 'staging']);
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const c of Object.values(PRODUCTS)) {
    assert.ok((lum('#FAF9F5') + 0.05) / (lum(c) + 0.05) >= 4.5, c);
    assert.ok(tileSvg(c).includes(MASTER_D), c);
  }
  const shape = (bg) => raster(64, bg, '#FFFFFF').filter((_, i) => i % 4 === 3);
  assert.deepEqual(shape('#000000'), shape('#7F1D1D'));
});
