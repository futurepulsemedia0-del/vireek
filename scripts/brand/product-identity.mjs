#!/usr/bin/env node
// Per-subdomain icons from the master symbol. Only tile and symbol COLOURS differ.
// Run: node scripts/brand/product-identity.mjs   (no dependencies; commit the output)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { MASTER_D, MASTER_H, MASTER_RECTS, MASTER_W } from './master-symbol.mjs';

const IVORY = '#FAF9F5';
/** symbol width / tile width, as in public/brand/vireek-tile.svg */
export const SYMBOL_RATIO = 0.64;
export const RADIUS_RATIO = 0.225;
const DEVELOPER = '#0D0D0D';
const INTERNAL = '#7F1D1D';
const TEST_DATA = '#B45309';
/**
 * Every host shows the original brand icon (ivory tile, black mark) unless it is listed here.
 * The colour says what kind of place a tab is: developer, internal staff, or test data.
 * Keys are the subdomain names under vireek.com; worker/product-icons.ts must list the same ones.
 */
export const PRODUCTS = {
  platform: DEVELOPER, mcp: DEVELOPER, api: DEVELOPER, hooks: DEVELOPER,
  one: INTERNAL,
  sandbox: TEST_DATA, staging: TEST_DATA,
};

const n = (v) => Math.round(v * 1000) / 1000;
function layout(size) {
  const k = (size * SYMBOL_RATIO) / MASTER_W;
  return { k, x: (size - MASTER_W * k) / 2, y: (size - MASTER_H * k) / 2 };
}

export function tileSvg(bg, fg = IVORY, size = 512) {
  const { k, x, y } = layout(size);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${n(size * RADIUS_RATIO)}" fill="${bg}"/>` +
    `<path fill="${fg}" transform="translate(${n(x)} ${n(y)}) scale(${Math.round(k * 1e6) / 1e6})" d="${MASTER_D}"/></svg>\n`
  );
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function raster(size, bg, fg = IVORY, rounded = true) {
  const { k, x, y } = layout(size);
  const rects = MASTER_RECTS.map(([a, b, c, d]) => [x + a * k, y + b * k, x + c * k, y + d * k]);
  const r = rounded ? size * RADIUS_RATIO : 0;
  const B = rgb(bg);
  const F = rgb(fg);
  const out = Buffer.alloc(size * size * 4);
  const overlap = (a0, a1, p) => Math.max(0, Math.min(a1, p + 1) - Math.max(a0, p));
  const inTile = (px, py) => {
    const dx = Math.max(r - px, px - (size - r), 0);
    const dy = Math.max(r - py, py - (size - r), 0);
    return dx * dx + dy * dy <= r * r;
  };
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let ink = 0; // exact area coverage: the symbol is rectangles only
      for (const [a, b, c, d] of rects) ink += overlap(a, c, px) * overlap(b, d, py);
      ink = Math.min(1, ink);
      let alpha = 1;
      if (r) {
        let hits = 0;
        for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) if (inTile(px + (i + 0.5) / 4, py + (j + 0.5) / 4)) hits += 1;
        alpha = hits / 16;
      }
      const o = (py * size + px) * 4;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(B[c] + (F[c] - B[c]) * ink);
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

const CRC = Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let b = 0; b < 8; b += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
export function png(size, rgba) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
export function ico(entries) {
  const head = Buffer.alloc(6 + entries.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(([size, data], i) => {
    const o = 6 + i * 16;
    head.writeUInt8(size % 256, o);
    head.writeUInt8(size % 256, o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(data.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...entries.map(([, d]) => d)]);
}

export function generate(outDir) {
  for (const [id, bg] of Object.entries(PRODUCTS)) {
    const dir = path.join(outDir, id);
    mkdirSync(dir, { recursive: true });
    const at = (s, rounded = true) => png(s, raster(s, bg, IVORY, rounded));
    writeFileSync(path.join(dir, 'favicon.svg'), tileSvg(bg));
    writeFileSync(path.join(dir, 'favicon.ico'), ico([16, 32, 48].map((s) => [s, at(s)])));
    writeFileSync(path.join(dir, 'favicon-96x96.png'), at(96));
    writeFileSync(path.join(dir, 'apple-touch-icon.png'), at(180, false)); // iOS applies its own mask
    writeFileSync(path.join(dir, 'icon-512.png'), at(512));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  generate(path.join(root, 'public/brand/products'));
  console.log(`[brand] ${Object.keys(PRODUCTS).length} product icon sets written to public/brand/products`);
}
