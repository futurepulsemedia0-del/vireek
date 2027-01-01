// One-off: replaces the old clay brand colour with petrol. Run: node scripts/color/apply-petrol.mjs
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const HEX = {
  '#9F4223': '#0B5C75', '#934126': '#0B5C75', '#C2512B': '#0B5C75', '#D97757': '#2E86A3',
  '#E78363': '#7DB8CC', '#F69271': '#7DB8CC', '#F09A7C': '#9CCBDA',
  '#FFF3EC': '#EEF6F8', '#FDEDE6': '#E6F1F5', '#F3CDBD': '#C3DDE6', '#F0D9CD': '#D3E6EC',
  '#A4432B': '#0B5C75', '#EFDCD3': '#D3E6EC',
  '#2A1E19': '#12303A', '#4A3128': '#285665', '#3A2A22': '#1D4450', '#221B17': '#14252B',
};
const edit = (file, fn) => {
  if (!existsSync(file)) return console.warn('missing:', file);
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) { writeFileSync(file, after); console.log('updated:', file); }
};
const swap = (s) => Object.entries(HEX).reduce((t, [a, b]) => t.replace(new RegExp(a, 'gi'), b), s);

const walk = (p) => (statSync(p).isDirectory()
  ? readdirSync(p).filter((n) => n !== 'node_modules').flatMap((n) => walk(join(p, n)))
  : [p]);
const SKIP = /tokens\.generated|color-law\.css|brand-colors\.ts/;
const FILES = ['src', 'supabase/functions', 'public', 'chrome-extension', 'index.html']
  .filter(existsSync).flatMap(walk)
  .filter((f) => /\.(tsx?|css|html|m?js|json|svg|webmanifest)$/.test(f) && !SKIP.test(f));

for (const file of FILES) {
  edit(file, (s) => {
    // Status colours must stay "warning", not become the brand colour.
    s = s.replace(/idling: '#d97757'/i, "idling: '#B7791F'")
      .replace(/warn: '#934126'/i, "warn: '#8F5B00'")
      .replace(/--warn:#934126/i, '--warn:#8F5B00');
    if (file.endsWith('BrandLogoGuide.tsx')) {
      s = s.split('\n').map((l) => (l.includes('on dark backgrounds') && l.includes('#D97757')
        ? l.replace('#D97757', '#7DB8CC').replace('217 119 87', '125 184 204').replace('5.9:1', '8.4:1') : l)).join('\n')
        .replace(/217 119 87/g, '46 134 163').replace(/\bClay\b/g, 'Petrol');
    }
    if (file.endsWith('lib/branding.ts')) s = s.replace("name: 'Clay'", "name: 'Petrol'");
    return swap(s)
      .replace(/\b(159|147)([ ,]+)(66|65)\2(35|38)\b/g, '11$292$2117')
      .replace(/rgb\(217 119 87\)/g, 'rgb(46 134 163)')
      .replace(/\b217([ ,]+)119\1(87)\b/g, '46$1134$1163')
      .replace(/\b217 90 46\b/g, '11 92 117')
      .replace(/\b255 176 150\b/g, '125 184 204')
      .replace(/\b255 240 235\b/g, '230 241 245')
      .replace(/\b252 203 187\b/g, '180 213 224')
      .replace(/\b69 35 24\b/g, '18 48 58')
      .replace(/\b127 66 46\b/g, '40 86 101')
      .replace('/* Card theme: terracotta.', '/* Card theme: petrol.');
  });
}

edit('src/styles/color-law.css', (s) => s
  .replace(/193 95 60|159 66 35/g, '11 92 117')
  .replace(/217 119 87|246 146 113/g, '125 184 204'));

edit('scripts/color/palette.mjs', (s) => {
  const a = s.indexOf('  accent: {');
  const b = s.indexOf('  cta: {', a);
  const accent = s.slice(a, b)
    .replace(/\[0\.672, 0\.131, 39\]/g, '[0.441, 0.080, 225]')
    .replace('anchorL: 0.672', 'anchorL: 0.441')
    .replace("on: { light: 'ink', dark: 'ink' }", "on: { light: 'white', dark: 'white' }")
    .replace('// Clay:', '// Petrol:');
  return (s.slice(0, a) + accent + s.slice(b))
    .replace(/fam\('accent', L \?[^\n]*/, "fam('accent', L ? '#0B5C75 #0B5C75 #0B5C75 #E6F1F5 #B4D5E0 #063F51 #08485C #063F51' : '#1D748F #7DB8CC #7DB8CC #12303A #285665 #A9D3E1 #19667E #19667E');")
    .replace("'aurora-1': '#D97757'", "'aurora-1': '#2E86A3'")
    .replace("'on-accent': '#141413'", "'on-accent': '#FFFFFF'")
    .replace("'brand-from': '#CC6B49', 'brand-to': '#CC6B49', 'on-brand': '#141413', 'viz-1': L ? '#A8390A' : '#D97757'",
      "'brand-from': '#0B5C75', 'brand-to': '#0B5C75', 'on-brand': '#FFFFFF', 'viz-1': L ? '#0B5C75' : '#7DB8CC'");
});
edit('scripts/color/surface-lib.test.ts', (s) => s
  .replace("'bg-accent text-on-accent dark:text-white'", "'bg-warning text-on-warning dark:text-white'"));
edit('src/lib/ui/interaction.test.ts', (s) => s
  .replace('(dark text on the bright accent)', '(white text on petrol)')
  .replace("toContain('dark:text-bg-primary')", "toContain('text-on-accent')"));
