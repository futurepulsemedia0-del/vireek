#!/usr/bin/env node
// One-time migration to the Vireek palette. Run from the repo root AFTER replacing scripts/color/palette.mjs:
//   node scripts/color/apply-vireek-palette.mjs && npm run tokens:build
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, relative, sep } from 'node:path';

const MAP = {"#FAF9F5":"#F6F9FA","#F0EEE6":"#E9F0F2","#141413":"#0E1518","#57564F":"#4F565A","#6C6A65":"#656B6E","#6C6B63":"#646C70","#84827C":"#7C8487","#E8E6DC":"#DBE5E9","#86847E":"#7C868B","#B0AEA5":"#A5B0B4","#676660":"#5E686C","#D97757":"#29BBBB","#9F4223":"#006D6E","#C76748":"#009192","#FFF0EB":"#DDFAFA","#FCCBBB":"#A9E4E4","#8F3513":"#005D5E","#E78363":"#3EC8C8","#F5906F":"#4ED5D5","#533AFD":"#8038D1","#4C2BF2":"#772CC7","#F0F3FF":"#F5F1FF","#CDD5FF":"#DDCFFA","#4921EB":"#7123BF","#4B27EF":"#7429C4","#4308E0":"#6916B6","#34C759":"#54BF5C","#007228":"#00731B","#009638":"#239634","#E7F9E8":"#E8F9E7","#BEE3C1":"#C0E3C0","#006020":"#006115","#46D466":"#61CC68","#56E272":"#6ED975","#FF383C":"#FB3B4C","#B80034":"#B90028","#F83036":"#F53548","#FFEFEF":"#FFEFEE","#FDC8C9":"#FDC9C6","#A7002E":"#A80023","#FF5E58":"#FF5B61","#FF7A71":"#FF7777","#FFCC00":"#F6B324","#7E6400":"#865E00","#9F7E00":"#AB7A00","#FBF3DD":"#FEF2DD","#E7D7AB":"#EDD4AB","#664F00":"#6E4C00","#FFDC7B":"#FFC24F","#FFECB7":"#FFD388","#0071E3":"#0069CD","#0058B3":"#0058AF","#0050A6":"#0051A2","#0066CE":"#005EB9","#005BBA":"#0053A5","#B7593A":"#008282","#ECEBE7":"#E6ECEF","#93928D":"#8C9497","#FF911E":"#4FCB9C","#6A9BCC":"#5B97D3","#788C5D":"#3C93AC","#86361A":"#005657","#3543AD":"#661898","#326DAB":"#2C5DD4","#808D53":"#339D34","#8F6200":"#7E6200","#6B4169":"#B13890","#009698":"#842400","#696964":"#898989","#EAF3FF":"#C4FFFE","#C1DBFF":"#68F2F1","#98C4FF":"#00DCDC","#6CABFF":"#00C1C2","#4792F4":"#00A7A7","#357BD5":"#008E8E","#2C66B0":"#007576","#295187":"#005E5E","#273E5D":"#004747","#1861B9":"#007272","#5385C9":"#009797","#85A8D8":"#65B6B6","#B8CBE6":"#ABD3D2","#F2EDEC":"#F1EEEB","#E3C1B6":"#E1C3B0","#D39581":"#CE9976","#BF694D":"#B96F37","#A8390A":"#974C00","#252523":"#171F23","#343431":"#232D32","#41413E":"#303B40","#C1C0B6":"#ABB7BB","#B0AFA8":"#9FA6A8","#94938C":"#838B8E","#53534F":"#3D4A51","#929089":"#7E898D","#363533":"#253137","#D0CEC4":"#BDC9CD","#84837C":"#737E82","#FFB096":"#48D8D3","#DA7857":"#33C9C5","#452318":"#003635","#7F422E":"#005957","#6E71FF":"#A97CF0","#B0BAFF":"#CAACFF","#7E87FF":"#A97CF0","#272B49":"#322745","#494F86":"#534370","#7A83FF":"#B688FE","#8893FF":"#C09AFF","#30D158":"#5ED167","#50E96F":"#6ADE72","#19351D":"#1B351C","#2F6336":"#315833","#43DE65":"#6BDE73","#54EC72":"#79EC80","#FF4245":"#FC425D","#FFA2A7":"#FF9397","#FF5855":"#FC425D","#452124":"#452223","#803E44":"#703B3D","#FF6560":"#FF6170","#FF7F78":"#FF7D85","#FFD600":"#FAC131","#372D07":"#3A2B07","#655406":"#604914","#FFE686":"#FFD16B","#FFF4C9":"#FFE1A3","#0091FF":"#4A9CF1","#8DC4FF":"#88C0FF","#1A95FF":"#4A9CF1","#172F48":"#182F49","#2C5885":"#2D4F75","#3E9FFF":"#58A9FF","#5EACFF":"#73B6FF","#777FFF":"#A97CF0","#201F1C":"#1B2022","#64635E":"#5D6568","#7082FF":"#8D6EED","#80B0EF":"#70ACFF","#B4D89C":"#B5E795","#E2A73B":"#E3A700","#AB80A7":"#A97483","#78DDE7":"#D86400","#AEADA5":"#A3AAAC","#0D2D56":"#003636","#073E7C":"#004A4A","#064FA0":"#005E5F","#1462BE":"#007474","#2B77D7":"#008B8B","#488EE9":"#00A2A2","#69A4F4":"#00B9BA","#8DBAF8":"#5DCCCC","#B4D0F6":"#9FDBDA","#87BAFF":"#00D1D2","#6194D9":"#00A7A7","#4F709D":"#267D7D","#3E4E64":"#2F5454","#302D2C":"#302D2B","#62453C":"#604737","#975E4C":"#936240","#CF775B":"#C97D46","#FF9877":"#FF9B51","#4C4A44":"#444B4E","#52504B":"#4B5154","#525149":"#4B5154","#6F6D67":"#676F72","#696761":"#60676B","#DD7A5A":"#29BBBB","#7F2500":"#004F50","#AF5232":"#007A7B","#701F00":"#004445","#F79271":"#3EC8C8","#FFA283":"#4ED5D5","#4D2DF3":"#782DC7","#3800C2":"#5A00A1","#3600BD":"#57009C","#4515E5":"#6C1CBA","#3D00D0":"#6100AC","#00531B":"#005411","#007F2E":"#007F1F","#004615":"#00470D","#FF5F58":"#FF5E63","#850023":"#86001A","#DC0020":"#DB0833","#7C0020":"#7C0017","#FF8D84":"#FF8C8A","#FFA39A":"#FFA29F","#5E4A00":"#634400","#876A00":"#906600","#4B3900":"#503700","#0056B2":"#0058AD","#003E84":"#003E7E","#006BD8":"#0069CD","#003A7B":"#003A78","#004C9D":"#004D9A","#00418A":"#004287","#983C1C":"#006364","#A1A099":"#9AA1A3","#A1A097":"#9AA1A3","#7F7E77":"#777F82","#83827B":"#80888B","#C6C4BA":"#B2BEC2","#FFA080":"#44D5D0","#FFD1C1":"#6AF4EF","#818AFF":"#AC7EF2","#AAB5FF":"#C9ABFF","#D4DBFF":"#E2D5FF","#9BA6FF":"#C09BFF","#41DD63":"#67DB70","#66FC81":"#85F88B","#FF5E5A":"#FF5C6D","#FF9CA2":"#FF9DA0","#FFCECF":"#FFCFCF","#FF8C84":"#FF8C91","#FFA29A":"#FFA2A4","#FFDB43":"#FFD781","#2798FF":"#4A9CF1","#82BEFF":"#85BEFF","#C3E0FF":"#C4E0FF","#68B1FF":"#68B0FF","#FFF4F1":"#DCFFFE","#FFE8E1":"#BDFDFC","#FFD4C6":"#A9F2F2","#FFB49C":"#89E2E1","#EF9477":"#5FCECE","#B35E42":"#079797","#934126":"#007474","#712F18":"#005656","#4F1F0E":"#003A3A","#2F1006":"#002020","#F5F6FF":"#F8F5FF","#E7EBFF":"#EFE8FF","#D1D8FF":"#E1D2FF","#B1BBFF":"#CCB0FF","#8D97FF":"#B484FF","#6C6FFF":"#9960E8","#402ACB":"#6529A7","#301F9F":"#4D1E82","#211475":"#37145F","#130A4D":"#220A3E","#E5FFE7":"#E6FFE6","#CCFFD1":"#CCFFCD","#ABFAB4":"#B6F6B7","#8DEB9A":"#9AE69C","#67D97A":"#77D37C","#18A141":"#3C9B44","#007C2C":"#0F7A23","#005C1F":"#005B13","#003E12":"#003E09","#002206":"#002303","#FFF4F2":"#FFF4F3","#FFE7E4":"#FFE7E5","#FFD1CB":"#FFD0CD","#FFAEA5":"#FFACA9","#FF7E75":"#FF7C7B","#D4222A":"#D02639","#AC0016":"#AA0023","#84000E":"#830019","#5E0006":"#5E000E","#3B0002":"#3B0005","#FFF6DF":"#FFF6E6","#FFF3D2":"#FFF0D7","#FFEDBC":"#FFE6BD","#FFE499":"#FFD794","#FAD97C":"#F8C66F","#CAA100":"#C78E00","#987900":"#976A00","#6E5600":"#6E4D00","#473600":"#493100","#231900":"#261700","#F2F7FF":"#F1F7FF","#E2EEFF":"#E0EEFF","#C8DFFF":"#C4DEFF","#A0C8FF":"#98C5FF","#6EACFF":"#5FA6FF","#3D8EF6":"#3988E6","#0057B3":"#0052A3","#004189":"#003E7F","#002C62":"#002B5D","#00193F":"#00193D","#FDFCF7":"#F8FDFF","#EEEDE8":"#E8EEF0","#DDDCD8":"#D8DDE0","#C5C4BF":"#BFC5C8","#A9A8A2":"#A2A9AC","#8D8C87":"#868D91","#73726C":"#6B7376","#595852":"#52595D","#44423D":"#3C4447","#2F2E28":"#272F33","#1C1B15":"#141C1F","#FF2D55":"#FB3B4C","#FF375F":"#FB3B4C"};
const INK = '14 21 24';
const EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.svg', '.json', '.webmanifest', '.xml', '.swift', '.kt', '.java', '.plist', '.py']);
const ROOTS = ['scripts/brand', 'scripts/blog', 'scripts/make-native-assets.mjs', 'src', 'public', 'supabase/functions', 'chrome-extension', 'android/app/src/main/res', 'ios/App/App', 'index.html', 'capacitor.config.ts', 'tailwind.config.js', 'scripts/color/contrast.test.ts', 'scripts/color/check-palette.mjs'];
let count = 0;

function edit(file) {
  const before = readFileSync(file, 'utf8');
  const name = relative('.', file).split(sep).join('/');
  let out = before.split('\n').map((line) => (/color-ok/.test(line) ? line : line
    .replace(/(#|%23)([0-9a-fA-F]{6})(?![0-9a-zA-Z_-])/g, (m, p, h) => (MAP['#' + h.toUpperCase()] ? p + MAP['#' + h.toUpperCase()].slice(1) : m))
    .replace(/(rgba?\()20([ ,]+)20([ ,]+)19\b/g, (m, p, a, b) => p + INK.split(' ').join(a)))).join('\n');
  if (name === 'scripts/color/contrast.test.ts') {
    const i = out.indexOf("describe('brand anchors stay put");
    const j = out.indexOf("  it('control borders are >= 3:1", i);
    if (i >= 0 && j > i) out = out.slice(0, i) + `describe('brand anchors', () => {
  const L = buildTheme('light').tok, D = buildTheme('dark').tok;
  it('brand hue is Vireek Teal and stays far from danger', () => {
    for (const t of ['light', 'dark']) {
      const k = buildTheme(t).tok;
      expect(Math.abs(rgbToOklch(k['accent-fill'])[2] - 195)).toBeLessThan(8);
      for (const role of ['fill', 'text', 'graphic']) expect(deltaE(k[\`accent-\${role}\`], k[\`danger-\${role}\`])).toBeGreaterThanOrEqual(0.15);
    }
  });
` + out.slice(j);
    out = out.replace('h1 - 38.76', 'h1 - 195').replace(/series 1 is brand Clay|viz-1 hue = Clay/g, 'series 1 is the brand hue');
  }
  if (name === 'scripts/color/check-palette.mjs') out = out.replace(/const BRAND_SEEDS = \[[^\]]*\];/, "const BRAND_SEEDS = ['#FFFFFF', '#000000', '#4285F4', '#EA4335', '#FBBC05', '#34A853', '#F25022', '#76B900'];");
  if (name === 'src/components/customers/brief/CustomerBrief.tsx') out = out.replace('text-red-600 dark:text-red-400', 'text-danger');
  if (name === 'src/components/account/AvatarUploader.tsx') out = out.replace('bg-black/45 text-white', 'bg-black/60 text-white');
  if (out !== before) { writeFileSync(file, out); count++; }
}
function walk(p) {
  let s; try { s = statSync(p); } catch { return; }
  if (s.isDirectory()) { for (const e of readdirSync(p)) if (!['node_modules', 'build', 'dist'].includes(e)) walk(join(p, e)); return; }
  const n = p.split(sep).join('/');
  const listed = ROOTS.includes(n);
  if (!listed && (!EXT.has(extname(p)) || /\.(test|spec)\.|tokens\.generated|brand-colors\.ts$|_test\./.test(n))) return;
  edit(p);
}
ROOTS.forEach(walk);
// remove third-party brand names from the colour docs and comments
writeFileSync('docs/design/BRAND_COLOR_SYSTEM.md', '# Vireek colour system\n\nSource of truth: scripts/color/palette.mjs (full token table: COLOR_TOKENS.md).\n\n- accent: Vireek Teal, brand and primary action\n- cta: Iris, live / AI signal only\n- info: Azure; success: Leaf; warning: Amber; danger: Crimson\n- neutrals: cool Mist / Deep Ink\n');
function reword(f, pairs) { let t; try { t = readFileSync(f, 'utf8'); } catch { return; } for (const [x, y] of pairs) t = t.replace(x, y); writeFileSync(f, t); }
reword('src/index.css', [[/Vireek design tokens — "Aurora Clay" \(v3\)[\s\S]*?Source of truth/, 'Vireek design tokens: Vireek Teal is brand and primary action, Iris (cta) is live / AI only.\n   Source of truth'], [/Clay \+ Blurple \+ lilac/g, 'Teal + Iris']]);
reword('scripts/color/tailwind-colors.mjs', [[/\(warm Anthropic neutrals\)|\(Apple red\)|\(Clay\)|\(Apple yellow\)|\(Apple green\)|\(Anthropic Sky\)|\(Stripe Blurple\)/g, '']]);
console.log(`updated ${count} files`);
