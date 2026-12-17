#!/usr/bin/env node
// Turns a REAL product screenshot into a shippable homepage asset.
//   npm i -D sharp                                   (once; also used by scripts/optimize-images.mjs)
//   node scripts/product-shot.mjs <answer|dispatch|recover> <screenshot.png|jpg> "<alt text>"
//
// Writes public/images/product/<key>.webp (max 1200 px wide, <= 150 KB: the limit enforced by
// src/lib/homeContent.test.ts) and prints the PRODUCT_SHOTS entry to paste into src/lib/homeContent.ts.
// Use a screenshot of the real dashboard with demo data. Never ship a render, a mock-up or a real customer's details.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const KEYS = ['answer', 'dispatch', 'recover'];
const MAX_BYTES = 150 * 1024;
const MAX_WIDTH = 1200;
const [key, input, alt] = process.argv.slice(2);

if (!KEYS.includes(key) || !input || !alt || alt.trim().length <= 10) {
  console.error('Usage: node scripts/product-shot.mjs <answer|dispatch|recover> <screenshot> "<alt text, more than 10 characters>"');
  process.exit(1);
}

const outDir = join('public', 'images', 'product');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `${key}.webp`);

let buf;
let used = 0;
for (const quality of [82, 76, 70, 64, 58, 52, 46, 40]) {
  buf = await sharp(input).resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality, effort: 6 }).toBuffer();
  used = quality;
  if (buf.length <= MAX_BYTES) break;
}
if (buf.length > MAX_BYTES) {
  console.error(`Still ${(buf.length / 1024).toFixed(0)} KB at quality ${used}. Crop the screenshot to the part that matters and run again.`);
  process.exit(1);
}

// Write the encoded buffer as-is: passing it back through sharp would re-encode it and change the size.
writeFileSync(out, buf);
const { width, height } = await sharp(buf).metadata();
console.log(`${out}: ${width}x${height}, ${(buf.length / 1024).toFixed(0)} KB (quality ${used})\n`);
console.log('Paste into PRODUCT_SHOTS in src/lib/homeContent.ts:\n');
console.log(`  ${key}: { src: '/images/product/${key}.webp', width: ${width}, height: ${height}, alt: ${JSON.stringify(alt)} },`);
