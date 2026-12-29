#!/usr/bin/env node
// Open Graph card of investors.vireek.com, drawn with the site's own card layout. Commit the output.
// Needs: npm i --no-save satori@0.67.1 @resvg/resvg-js@2.6.2 @fontsource/sora@5.3.1 @fontsource/inter@5.3.2
// Run:   node --experimental-strip-types scripts/brand/investors-og.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadBrand, loadFonts, renderSymbolDataUri } from './lib.mjs';
import { buildCardTree, createRenderer } from './og-layout.mjs';

const brand = await loadBrand();
const render = await createRenderer({ fonts: loadFonts() });
const tree = buildCardTree({
  brand,
  title: 'Investor relations',
  tagline: 'Contact Vireek about investment.',
  kindLabel: 'Company',
  host: 'investors.vireek.com',
  symbolUri: await renderSymbolDataUri(256),
});
// Padding stays inside the 1200x630 frame on every satori version.
tree.props.style.boxSizing = 'border-box';
writeFileSync(path.join(ROOT, 'public/brand/investors-og.png'), await render(tree, 1200, 630));
console.log('[brand] public/brand/investors-og.png written');
