// scripts/staging/icons.mjs
// Staging icons: the unchanged master mark on the existing staging grey (public/brand/logos/logo-4-staging.png).
import { deflateSync } from 'node:zlib';
import { MASTER_D, MASTER_H, MASTER_RECTS, MASTER_W } from '../brand/master-symbol.mjs';

const GREY = [0x52, 0x52, 0x52];
const PAPER = [0xfa, 0xf9, 0xf5];
// Same proportions as the staging logo: mark width 64% of the tile, corner radius 22%.
const MARK_WIDTH = 0.64;
const RADIUS = 0.223;

export function stagingSvg() {
  const size = 512;
  const scale = (size * MARK_WIDTH) / MASTER_W;
  const x = (size - MASTER_W * scale) / 2;
  const y = (size - MASTER_H * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${Math.round(size * RADIUS)}" fill="#525252"/><path transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(5)})" fill="#FAF9F5" d="${MASTER_D}"/></svg>\n`;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => (buf.reduce((c, b) => CRC[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** @param {boolean} square full-bleed tile for touch and maskable icons (the OS rounds them) */
export function stagingPng(size, square = false) {
  const SS = 4;
  const scale = (size * MARK_WIDTH) / MASTER_W;
  const left = (size - MASTER_W * scale) / 2;
  const top = (size - MASTER_H * scale) / 2;
  const radius = square ? 0 : size * RADIUS;
  const inTile = (x, y) => {
    const dx = Math.max(radius - x, x - (size - radius), 0);
    const dy = Math.max(radius - y, y - (size - radius), 0);
    return dx * dx + dy * dy <= radius * radius;
  };
  const inMark = (x, y) => {
    const mx = (x - left) / scale;
    const my = (y - top) / scale;
    return MASTER_RECTS.some(([x0, y0, x1, y1]) => mx >= x0 && mx < x1 && my >= y0 && my < y1);
  };
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let tile = 0;
      let mark = 0;
      for (let j = 0; j < SS; j += 1) {
        for (let i = 0; i < SS; i += 1) {
          const px = x + (i + 0.5) / SS;
          const py = y + (j + 0.5) / SS;
          if (!inTile(px, py)) continue;
          tile += 1;
          if (inMark(px, py)) mark += 1;
        }
      }
      const at = y * (size * 4 + 1) + 1 + x * 4;
      const share = tile ? mark / tile : 0;
      for (let c = 0; c < 3; c += 1) raw[at + c] = Math.round(GREY[c] + (PAPER[c] - GREY[c]) * share);
      raw[at + 3] = Math.round((tile / (SS * SS)) * 255);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** ICO container holding one PNG image. */
export function stagingIco(size = 48) {
  const png = stagingPng(size);
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.set([size, size], 6);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
