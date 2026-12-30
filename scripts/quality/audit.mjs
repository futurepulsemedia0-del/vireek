#!/usr/bin/env node
// Vireek quality audit — zero dependencies. Usage:
//   node scripts/audit.mjs <projectRoot> [--out dir] [--run-scripts] [--build] [--core regex]
// Every metric carries an independently reproducible shell command (`cmd`).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const flagVal = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const root = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && ['out', 'core'].includes(args[i - 1].slice(2)))) || '.');
const outDir = path.resolve(flagVal('out', './quality-out'));
const RUN_SCRIPTS = args.includes('--run-scripts');
const DO_BUILD = args.includes('--build');
const CORE_RE = new RegExp(flagVal('core', 'call|dispatch|billing|payment|checkout|login|signin|sign-in|appointment|job|inbox|schedul|voice|phone'), 'i');
fs.mkdirSync(outDir, { recursive: true });

const IGN = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.next', '.turbo', 'playwright-report', 'test-results', 'storybook-static', '.quality', 'quality-out']);
const walk = (d, acc = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (IGN.has(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.isFile()) acc.push(p); } return acc; };
const R = (p) => path.relative(root, p).split(path.sep).join('/');
const cache = new Map();
const txt = (f) => { if (cache.has(f)) return cache.get(f); let s = ''; try { const st = fs.statSync(f); if (st.size < 2_000_000) s = fs.readFileSync(f, 'utf8'); } catch {} cache.set(f, s); return s; };
const lines = (f) => txt(f).split('\n').length;

const ALL = walk(root);
const hasSrc = ALL.some((f) => R(f).startsWith('src/'));
const isTest = (r) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(r) || /(^|\/)__tests__\//.test(r);
const isStory = (r) => /\.stories\.[jt]sx?$/.test(r);
const CODE = ALL.filter((f) => /\.[cm]?[jt]sx?$/.test(f));
const SRC = CODE.filter((f) => { const r = R(f); return (!hasSrc || r.startsWith('src/')) && !isTest(r) && !isStory(r) && !r.endsWith('.d.ts') && !/(^|\/)(locales?|i18n\/locales)\//.test(r); });
const TSX = SRC.filter((f) => f.endsWith('.tsx') || f.endsWith('.jsx'));
const CSS = ALL.filter((f) => /\.(css|scss)$/.test(f) && (!hasSrc || R(f).startsWith('src/')));
const TOKEN_FILE = /(^|\/)(tokens?|theme|colors?|palette|design-?tokens?)[^/]*\.(css|scss|[jt]sx?|json)$|tailwind\.config\.|(^|\/)(index|globals?)\.css$/i;

const M = {}, OFF = {};
const set = (id, value, status, cmd, note = '') => { M[id] = { value, status, cmd, note }; };
const scan = (id, files, re, cmd, o = {}) => {
  let total = 0; const per = [];
  for (const f of files) { const s = txt(f); if (!s) continue; const c = o.fn ? o.fn(s, f) : (s.match(re) || []).length; if (c) { total += c; per.push({ file: R(f), count: c }); } }
  per.sort((a, b) => b.count - a.count); OFF[o.cat || id] = per; set(id, total, o.status || 'VERIFIED', cmd, o.note || ''); return total;
};

// balanced JSX tag scanner (handles {} depth, quotes, arrow functions)
function* tags(src, name) {
  const re = new RegExp('<' + name + '(?=[\\s/>])', 'g'); let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, d = 0, q = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === q && src[i - 1] !== '\\') q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') d++; else if (c === '}') d--; else if (c === '>' && d <= 0) break;
    }
    yield { text: src.slice(m.index, i + 1), line: src.slice(0, m.index).split('\n').length };
  }
}
const countTags = (names, pred) => (s) => { let c = 0; for (const n of names) for (const t of tags(s, n)) if (pred(t.text)) c++; return c; };

// ---------- E0 inventory ----------
const pages = SRC.filter((f) => /(^|\/)pages\//.test(R(f)) && /\.[jt]sx$/.test(f));
const comps = SRC.filter((f) => /(^|\/)components\//.test(R(f)) && /\.[jt]sx$/.test(f));
const testFiles = ALL.filter((f) => isTest(R(f)));
const cls = (f) => { const r = R(f), s = txt(f); const t = new Set(); if (/(^|\/)(e2e|playwright|cypress)\//.test(r) || /@playwright\/test|cy\.visit/.test(s)) t.add('e2e'); if (/\baxe\b|toHaveNoViolations|axe-core|a11y/i.test(s + r)) t.add('a11y'); if (/toHaveScreenshot|toMatchSnapshot\([^)]*png|chromatic|percy|visual/i.test(s + r)) t.add('visual'); if (!t.size) t.add('unit'); return t; };
const tc = { unit: [], e2e: [], a11y: [], visual: [] }; for (const f of testFiles) for (const k of cls(f)) tc[k].push(f);
set('src_files', SRC.length, 'VERIFIED', "find src -type f \\( -name '*.ts' -o -name '*.tsx' \\) ! -name '*.test.*' ! -name '*.spec.*' ! -name '*.stories.*' | wc -l");
set('pages', pages.length, 'VERIFIED', "find src/pages -type f \\( -name '*.tsx' -o -name '*.jsx' \\) ! -name '*.test.*' | wc -l");
set('components', comps.length, 'VERIFIED', "find src/components -type f -name '*.tsx' ! -name '*.test.*' ! -name '*.stories.*' | wc -l");
set('tests_total', testFiles.length, 'VERIFIED', "find . -path ./node_modules -prune -o -type f \\( -name '*.test.*' -o -name '*.spec.*' \\) -print | wc -l");
for (const k of Object.keys(tc)) set('tests_' + k, tc[k].length, 'VERIFIED', `classification by path/content heuristics in scripts/audit.mjs (cls()); see tests-inventory.csv`);
const stories = ALL.filter((f) => isStory(R(f)));
set('stories', stories.length, 'VERIFIED', "find . -path ./node_modules -prune -o -name '*.stories.*' -print | wc -l");
const mig = ALL.filter((f) => /(^|\/)supabase\/migrations\/.*\.sql$/.test(R(f)));
set('migrations', mig.length, 'VERIFIED', 'ls supabase/migrations/*.sql | wc -l');
const fnDirs = fs.existsSync(path.join(root, 'supabase/functions')) ? fs.readdirSync(path.join(root, 'supabase/functions'), { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('_')).map((e) => e.name) : [];
set('edge_functions', fnDirs.length, 'VERIFIED', "ls -d supabase/functions/*/ | grep -v '/_' | wc -l");

// routes
const impMapOf = (f) => {
  const s = txt(f), map = {};
  for (const m of s.matchAll(/import\s+([^'";]+?)\s+from\s+['"]([^'"]+)['"]/g)) {
    const [def, named] = [m[1].match(/^(\w+)/), m[1].match(/\{([^}]+)\}/)];
    if (def) map[def[1]] = m[2];
    if (named) for (const n of named[1].split(',')) { const nm = n.trim().split(/\s+as\s+/).pop(); if (nm) map[nm] = m[2]; }
  }
  for (const m of s.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(?:React\.)?lazy\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]/g)) map[m[1]] = m[2];
  return map;
};
const resolveImp = (from, spec) => {
  let base; if (spec.startsWith('@/')) base = path.join(root, 'src', spec.slice(2)); else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec); else return null;
  for (const e of ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts']) { const p = base + e; if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; }
  return null;
};
const routeFiles = SRC.filter((f) => /(^|\/)(App|AppRoutes|routes|Routes|router)\.[jt]sx?$/.test(R(f)));
const routes = [];
for (const f of routeFiles) {
  const imp = impMapOf(f);
  for (const t of tags(txt(f), 'Route')) {
    const p = /\bpath=(?:"([^"]+)"|'([^']+)'|\{["'`]([^"'`]+)["'`]\})/.exec(t.text); const idx = /\bindex\b/.test(t.text);
    const cands = [...(/element=\{([\s\S]*)\}/.exec(t.text)?.[1].matchAll(/<\s*([A-Z]\w+)/g) || [])].map((m) => m[1]); const c2 = /Component=\{(\w+)\}/.exec(t.text); if (c2) cands.push(c2[1]);
    let file = null; for (const c of cands) { const r = imp[c] && resolveImp(f, imp[c]); if (r && /(^|\/)pages\//.test(R(r))) { file = r; break; } if (r && !file) file = r; }
    if (p || idx) routes.push({ path: p ? (p[1] || p[2] || p[3]) : '(index)', comp: cands.join('>'), file: file ? R(file) : '', declaredIn: R(f) });
  }
}
set('routes', routes.length, routeFiles.length ? 'VERIFIED' : 'NOT RUN', "grep -rEo '<Route[[:space:]]' src/App.tsx | wc -l", routeFiles.length ? 'nested relative paths are counted as declared' : 'no App/routes file found');

// root junk
const rootEntries = fs.readdirSync(root, { withFileTypes: true });
const JUNK_F = /\.(patch|diff|orig|rej|tmp|bak|log|swp|zip|tgz)$|~$|^\.DS_Store$|^(tmp|temp|scratch)|copy|\(\d+\)/i;
const KNOWN_DIRS = new Set(['src', 'public', 'supabase', 'e2e', 'tests', 'test', 'docs', 'scripts', '.github', '.storybook', '.husky', '.vscode', 'android', 'ios', 'node_modules', 'dist', 'build', 'coverage', 'playwright', '.quality', 'quality-out', 'tools', 'infra', 'deploy', '.git', '.claude', '.cursor', '.idea', 'stories', 'cypress', 'k6', 'load-tests']);
const junkFiles = rootEntries.filter((e) => e.isFile() && JUNK_F.test(e.name)).map((e) => e.name);
const oddDirs = rootEntries.filter((e) => e.isDirectory() && !KNOWN_DIRS.has(e.name)).map((e) => e.name);
const rootFiles = rootEntries.filter((e) => e.isFile()).map((e) => e.name);
set('root_files_total', rootFiles.length, 'VERIFIED', 'ls -p | grep -v / | wc -l');
set('root_junk_files', junkFiles.length, 'VERIFIED', "ls -p | grep -v / | grep -Ei '\\.(patch|diff|orig|rej|tmp|bak|log|swp|zip|tgz)$|~$|copy|\\([0-9]+\\)' | wc -l");
set('root_unknown_dirs', oddDirs.length, 'INFERRED', 'ls -d */ (compare against allowlist in audit.mjs)', 'allowlist-based; review manually for misspelled dirs: ' + oddDirs.slice(0, 15).join(', '));
OFF.root_junk = [...junkFiles.map((n) => ({ file: n, count: (() => { try { return fs.statSync(path.join(root, n)).size; } catch { return 0; } })() })), ...oddDirs.map((n) => ({ file: n + '/', count: 0 }))];

// ---------- E1 tokens ----------
const styled = [...TSX, ...SRC.filter((f) => /\.[jt]s$/.test(f)), ...CSS];
const nonToken = styled.filter((f) => !TOKEN_FILE.test(R(f)));
scan('text_px', [...TSX, ...CSS], /text-\[\d+(?:\.\d+)?px\]/g, "grep -rEo 'text-\\[[0-9.]+px\\]' src --include='*.tsx' --include='*.css' | wc -l");
scan('hex_colors', nonToken, /(?<![A-Za-z0-9&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b(?![\w-])/g, "grep -rEo '#[0-9a-fA-F]{3,8}\\b' src --include='*.tsx' --include='*.ts' --include='*.css' | grep -v tokens | wc -l", { note: 'excludes token/theme/tailwind.config/index.css; may include url fragments/anchors' });
scan('fn_colors', nonToken, /\b(?:rgba?|hsla?)\(\s*\d/g, "grep -rEo '(rgba?|hsla?)\\([[:space:]]*[0-9]' src | wc -l");
scan('raw_palette', TSX, /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|divide|outline|decoration|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])/g, "grep -rEo '(bg|text|border|ring|fill|stroke)-(slate|gray|red|green|blue|white|black)[a-z0-9-]*' src --include='*.tsx' | wc -l");
scan('arb_shadow', TSX, /(?<![\w-])shadow-\[|boxShadow\s*:/g, "grep -rE 'shadow-\\[|boxShadow:' src --include='*.tsx' | wc -l");
scan('arb_radius', TSX, /(?<![\w-])rounded(?:-[a-z]{1,2})?-\[|borderRadius\s*:\s*['"\d]/g, "grep -rE 'rounded(-[a-z]{1,2})?-\\[|borderRadius:' src --include='*.tsx' | wc -l");
scan('arb_px', TSX, /(?<![\w-])(?:w|h|min-w|min-h|max-w|max-h|p|px|py|m|mx|my|gap|top|bottom|start|end|size)-\[\d+(?:\.\d+)?px\]/g, "grep -rEo '(w|h|p|m|gap|top)-\\[[0-9.]+px\\]' src --include='*.tsx' | wc -l");
scan('inline_style', TSX, /style=\{\{/g, "grep -rF 'style={{' src --include='*.tsx' | wc -l");

// raw tables
scan('raw_tables', TSX, null, "grep -rlE '<table[ >]' src --include='*.tsx' (count of <table tags: grep -rEo '<table[ >]' src | wc -l)", { fn: (s) => (s.match(/<table[\s>]/g) || []).length });
scan('datatable_uses', TSX, /<DataTable[\s>]/g, "grep -rEo '<DataTable[ >]' src | wc -l");

// ---------- E2 RTL / i18n ----------
const PHYS = {
  rtl_margin_padding: /(?<![\w-])-?(?:ml|mr|pl|pr)-(?:\d|\[|px|auto)/g,
  rtl_inset_left_right: /(?<![\w-])-?(?:left|right)-(?:\d|\[|px|full|1\/2)/g,
  rtl_border_lr: /(?<![\w-])(?:border|rounded)-[lr](?:-|\b)(?![\w-]*:)/g,
  rtl_text_float: /(?<![\w-])(?:text|float)-(?:left|right)\b/g,
};
let rtlTotal = 0;
for (const [id, re] of Object.entries(PHYS)) rtlTotal += scan(id, TSX, re, `grep -rEo '${re.source.replace(/\(\?<!\[\\w-\]\)/, '')}' src --include='*.tsx' | wc -l  (approx; see audit.mjs PHYS)`);
set('rtl_physical_tsx_total', rtlTotal, 'VERIFIED', 'sum of rtl_* tsx metrics');
OFF.rtl_physical_total = (() => { const m = new Map(); for (const k of Object.keys(PHYS)) for (const o of OFF[k]) m.set(o.file, (m.get(o.file) || 0) + o.count); return [...m].map(([file, count]) => ({ file, count })).sort((a, b) => b.count - a.count); })();
scan('rtl_physical_css', CSS, /(?<![-\w])(?:margin|padding|border)-(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)|(?<![-\w])(?:left|right)\s*:\s*[-\d]/g, "grep -rEo '(margin|padding|border)-(left|right)[[:space:]]*:|text-align:[[:space:]]*(left|right)|float:[[:space:]]*(left|right)' src --include='*.css' | wc -l");
scan('rtl_dir_icons', TSX, null, "grep -rE 'Arrow(Left|Right)|Chevrons?(Left|Right)' src --include='*.tsx' | grep -v import | wc -l", { fn: (s) => s.split('\n').filter((l) => !/^\s*(import|\}\s*from)/.test(l) && /\b(Arrow(Big)?(Left|Right)|Chevrons?(Left|Right))\b/.test(l)).length });
// RTL-aware usage (good signals)
scan('rtl_logical_used', TSX, /(?<![\w-])(?:ms|me|ps|pe|start|end)-(?:\d|\[|px|auto|full)|text-(?:start|end)\b|rtl:|ltr:/g, "grep -rEo '(ms|me|ps|pe)-[0-9]|text-(start|end)|rtl:|ltr:' src --include='*.tsx' | wc -l", { cat: 'rtl_logical_used' });
// manual formatting
scan('fmt_tolocale_noarg', SRC, /\.toLocale(?:Date|Time)?String\(\s*\)/g, "grep -rEo '\\.toLocale(Date|Time)?String\\([[:space:]]*\\)' src | wc -l");
scan('fmt_tofixed', TSX, /\.toFixed\(\d\)/g, "grep -rEo '\\.toFixed\\([0-9]\\)' src --include='*.tsx' | wc -l", { note: 'candidate manual number/money formatting (INFERRED relevance)' });
scan('fmt_currency_literal', TSX, /['"`>]\s*[$€£]\s*\{|\$\{[^}]*\}\s*(?:USD|EUR|GBP)|['"`]\$['"`]\s*\+/g, "grep -rE \"[$€£][[:space:]]*\\{\" src --include='*.tsx' | wc -l");
scan('fmt_date_manual', SRC, /\.get(?:Hours|Minutes|Date|Month|FullYear|Day)\(\)|toISOString\(\)\.(?:slice|split|substring)/g, "grep -rEo '\\.get(Hours|Minutes|Date|Month|FullYear|Day)\\(\\)|toISOString\\(\\)\\.(slice|split)' src | wc -l");
scan('fmt_intl_used', SRC, /new Intl\.(?:NumberFormat|DateTimeFormat|RelativeTimeFormat|ListFormat)/g, "grep -rEo 'new Intl\\.[A-Za-z]+' src | wc -l");
// hardcoded text
scan('hardcoded_jsx_text', TSX, null, "grep -rEn '>[[:space:]]*[A-Za-z][A-Za-z ,.!?-]{2,}<' src --include='*.tsx' | wc -l  (single-line only: undercounts)", { status: 'INFERRED', fn: (s) => s.split('\n').filter((l) => />\s*[A-Za-z][A-Za-z ,.'!?:-]{2,}[A-Za-z.!?]\s*</.test(l) && !/[=;(]\s*[^"'`]*>\s*[A-Za-z]+\s*<\s*[A-Za-z]/.test(l.replace(/<[^>]*>/g, '')) && !/^\s*(\/\/|\*|import)/.test(l)).length });
scan('hardcoded_props', TSX, /\b(?:placeholder|title|aria-label|alt|label|description|tooltip)=("[^"{}]*[A-Za-z]{2,}[^"{}]*")/g, "grep -rEo '(placeholder|title|aria-label|alt|label)=\"[^\"{}]*[A-Za-z]{2,}' src --include='*.tsx' | wc -l", { status: 'INFERRED' });
const usesT = (s) => /\bt\(|useTranslation|<Trans\b|\$t\(|i18n\./.test(s);
const pagesNoT = pages.filter((f) => !usesT(txt(f)));
OFF.pages_without_t = pagesNoT.map((f) => ({ file: R(f), count: lines(f) })).sort((a, b) => b.count - a.count);
set('pages_without_t', pagesNoT.length, 'VERIFIED', "for f in $(find src/pages -name '*.tsx'); do grep -qE '\\bt\\(|useTranslation|<Trans' $f || echo $f; done | wc -l", 'a page may delegate text to child components that use t(); INFERRED relevance');

// locales
const locRootCands = ['public/locales', 'src/locales', 'src/i18n/locales', 'locales', 'src/i18n'].map((p) => path.join(root, p)).filter((p) => fs.existsSync(p) && fs.statSync(p).isDirectory());
const flatten = (o, p = '', acc = {}) => { for (const [k, v] of Object.entries(o)) { const key = p ? p + '.' + k : k; if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, acc); else acc[key] = v; } return acc; };
const loc = {}; let locParseErr = 0, locRoot = null;
for (const lr of locRootCands) {
  const js = walk(lr).filter((f) => f.endsWith('.json')); if (!js.length) continue; locRoot = R(lr);
  for (const f of js) {
    const rel = path.relative(lr, f).split(path.sep); let lang, ns;
    if (rel.length > 1) { lang = rel[0]; ns = rel.slice(1).join('/').replace(/\.json$/, ''); } else { lang = rel[0].replace(/\.json$/, ''); ns = '_'; }
    try { (loc[lang] ||= {})[ns] = flatten(JSON.parse(txt(f))); } catch { locParseErr++; }
  }
  break;
}
const langs = Object.keys(loc).sort();
if (locRoot) {
  set('locale_root', locRoot, 'VERIFIED', 'ls ' + locRoot); set('locale_parse_errors', locParseErr, 'VERIFIED', `for f in $(find ${locRoot} -name '*.json'); do node -e "JSON.parse(require('fs').readFileSync('$f'))" || echo $f; done | wc -l`);
  for (const l of langs) set('locale_files_' + l, Object.keys(loc[l]).length, 'VERIFIED', `find ${locRoot}/${l} -name '*.json' | wc -l   (or flat: ${locRoot}/${l}.json)`);
  const base = loc.en ? 'en' : langs[0]; const matrix = []; let miss = 0, extra = 0; OFF.locale_missing_keys = [];
  for (const ns of Object.keys(loc[base] || {})) for (const l of langs) {
    const a = loc[base][ns], b = (loc[l] || {})[ns];
    if (!b) { matrix.push({ ns, lang: l, missing: Object.keys(a).length, extra: 0, note: 'namespace file absent' }); if (l !== base) { miss += Object.keys(a).length; OFF.locale_missing_keys.push({ file: `${l}/${ns}`, count: Object.keys(a).length }); } continue; }
    const m = Object.keys(a).filter((k) => !(k in b)).length, e = Object.keys(b).filter((k) => !(k in a)).length;
    matrix.push({ ns, lang: l, missing: m, extra: e, note: '' }); if (l !== base) { miss += m; extra += e; if (m) OFF.locale_missing_keys.push({ file: `${l}/${ns}`, count: m }); }
  }
  OFF.locale_missing_keys.sort((a, b) => b.count - a.count);
  set('locale_missing_keys', miss, 'VERIFIED', `node scripts/audit.mjs (compares every lang to '${base}' per namespace); see locale-matrix.csv`);
  set('locale_extra_keys', extra, 'VERIFIED', 'same as above; keys present in lang but absent in base');
  fs.writeFileSync(path.join(outDir, 'locale-matrix.csv'), 'namespace,lang,missing_vs_' + base + ',extra_vs_' + base + ',note\n' + matrix.map((r) => [r.ns, r.lang, r.missing, r.extra, r.note].join(',')).join('\n') + '\n');
  const allSrc = SRC.map((f) => txt(f)).join('\n'); const orph = [];
  const lits = new Set(allSrc.match(/(?<=['"`])[\w.:-]+(?=['"`])/g) || []);
  const dyn = new Set(allSrc.match(/[\w.-]+(?=\.\$\{|\.['"] ?\+)/g) || []);
  for (const ns of Object.keys(loc[base] || {})) for (const k of Object.keys(loc[base][ns])) { const pre = k.split('.').slice(0, -1).join('.'); if (!lits.has(k) && !lits.has(ns + ':' + k) && !dyn.has(pre)) orph.push({ file: `${ns}:${k}`, count: 1 }); }
  OFF.locale_orphan_keys = orph; set('locale_orphan_keys', orph.length, 'INFERRED', 'for each base key: grep -rF "<key>" src | wc -l == 0', 'dynamic keys (t(`a.${x}`)) cause false positives');
} else set('locale_root', 'none', 'NOT RUN', 'find . -type d -name locales', 'no locales directory found');

// ---------- E3 a11y static ----------
scan('a11y_div_onclick', TSX, null, "grep -rEzo '<div[^>]*onClick' src --include='*.tsx' | tr '\\0' '\\n' | grep -c '<div'", { fn: countTags(['div', 'span'], (t) => /\sonClick=/.test(t) && !/\brole=/.test(t)) });
scan('a11y_img_no_alt', TSX, null, "grep -rEzo '<img[^>]*>' src --include='*.tsx' | tr '\\0' '\\n' | grep -vc 'alt='", { fn: countTags(['img', 'Image'], (t) => !/\balt=/.test(t)) });
scan('a11y_input_no_label', TSX, null, 'static heuristic: <input|Input|Textarea|select> without aria-label/aria-labelledby/id (see audit.mjs)', { status: 'INFERRED', fn: countTags(['input', 'Input', 'textarea', 'Textarea', 'select'], (t) => !/aria-label|aria-labelledby|\bid=|type=["']hidden|\{\.\.\./.test(t)) });
scan('a11y_icon_btn_no_name', TSX, null, 'static heuristic: <Button size="icon"|IconButton> without aria-label', { status: 'INFERRED', fn: countTags(['Button', 'IconButton', 'button'], (t) => (/size=["{]+\s*["']?icon/.test(t) || /^<IconButton/.test(t)) && !/aria-label|aria-labelledby|\btitle=/.test(t)) });
scan('a11y_small_target_cls', TSX, null, 'static heuristic: button with h-/w-/size- 1..5 (<24px) without min-h/min-w', { status: 'INFERRED', fn: countTags(['Button', 'button'], (t) => /(?<![\w-])(?:h|w|size)-(?:[1-5]|\[(?:\d|1\d|2[0-3])px\])(?![\w\d.-])/.test(t) && !/min-[hw]-/.test(t)) });
const focusSrc = [...TSX, ...CSS];
scan('a11y_outline_none', focusSrc, /outline-none|outline:\s*(?:none|0)\b/g, "grep -rEo 'outline-none|outline:[[:space:]]*(none|0)' src | wc -l");
scan('a11y_focus_visible', focusSrc, /focus-visible[:\w-]|:focus-visible/g, "grep -rEo 'focus-visible' src | wc -l");
scan('a11y_reduced_motion', [...focusSrc, ...SRC], /prefers-reduced-motion|motion-reduce:|useReducedMotion|reducedMotion/g, "grep -rEo 'prefers-reduced-motion|motion-reduce:|useReducedMotion' src | wc -l");
scan('a11y_forced_colors', [...focusSrc, ...SRC], /forced-colors|-ms-high-contrast/g, "grep -rEo 'forced-colors' src | wc -l");
scan('a11y_motion_usage', TSX, /\banimate-(?:spin|pulse|bounce|ping)\b|framer-motion|<motion\./g, "grep -rEo 'animate-(spin|pulse|bounce|ping)|framer-motion|<motion\\.' src | wc -l");
const axeFiles = tc.a11y; OFF.axe_tests = axeFiles.map((f) => ({ file: R(f), count: lines(f) }));

// ---------- E4 performance ----------
const bigFiles = SRC.map((f) => ({ file: R(f), count: lines(f) })).filter((x) => x.count > 800).sort((a, b) => b.count - a.count);
OFF.large_files = bigFiles; set('files_over_800_lines', bigFiles.length, 'VERIFIED', "find src -name '*.ts*' ! -name '*.test.*' -exec wc -l {} + | awk '$1>800' | grep -v total | wc -l");
const lazyN = SRC.reduce((a, f) => a + (txt(f).match(/(?:React\.)?lazy\(\s*\(\)\s*=>\s*import\(/g) || []).length, 0);
set('lazy_imports', lazyN, 'VERIFIED', "grep -rEo 'lazy\\(\\(\\)[[:space:]]*=>[[:space:]]*import\\(' src | wc -l");
set('lazy_vs_pages_pct', pages.length ? Math.round((lazyN / pages.length) * 100) : 0, 'INFERRED', 'lazy_imports / pages * 100', 'only meaningful if pages are routed through lazy()');
const HEAVY = ['moment', 'lodash', '@mui/material', 'antd', 'three', 'chart.js', 'recharts', 'd3', 'monaco-editor', 'pdfjs-dist', 'xlsx', 'firebase', 'aws-sdk', '@fullcalendar/core', 'mapbox-gl', 'leaflet', 'framer-motion', 'highcharts', '@tensorflow/tfjs', 'jspdf', 'html2canvas', 'exceljs'];
let pkg = {}; try { pkg = JSON.parse(txt(path.join(root, 'package.json'))); } catch {}
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
const heavyFound = HEAVY.filter((h) => deps[h]);
OFF.heavy_deps = heavyFound.map((h) => ({ file: h, count: SRC.filter((f) => new RegExp(`from ['"]${h.replace('/', '\\/')}[/'"]`).test(txt(f))).length }));
set('heavy_deps', heavyFound.length, 'VERIFIED', "node -e \"const p=require('./package.json');console.log(Object.keys({...p.dependencies,...p.devDependencies}).filter(d=>HEAVY.includes(d)))\"", heavyFound.join(', '));
scan('select_star', SRC, /\.select\(\s*(?:'\*'|"\*"|`\*`)\s*\)|\.select\(\s*\)/g, "grep -rEo \"\\.select\\(['\\\"\\`]\\*['\\\"\\`]\\)|\\.select\\(\\)\" src | wc -l");
scan('n_plus_one_candidates', SRC, null, 'heuristic: await + .from(/supabase/fetch within 600 chars after for(/.map(async/forEach(async', { status: 'INFERRED', fn: (s) => { let c = 0; for (const m of s.matchAll(/\bfor\s*\(|\.map\(\s*async|\.forEach\(\s*async/g)) { const w = s.slice(m.index, m.index + 600); if (/await\s+[^;\n]*(\.from\(|supabase\.|fetch\(|\.invoke\()/.test(w)) c++; } return c; } });
const migText = mig.map((f) => txt(f)).join('\n');
const fkCols = [...migText.matchAll(/(?:^|[,(]\s*)"?(\w+_id)"?\s+(?:uuid|bigint|int\w*|text)[^,\n]*references\s+[\w."]+/gim)].map((m) => m[1]);
const idxCols = migText.match(/create\s+(?:unique\s+)?index[^;]*?\(([^)]*)\)/gi)?.join(' ') || '';
const fkNoIdx = [...new Set(fkCols)].filter((c) => !new RegExp('\\b' + c + '\\b').test(idxCols));
OFF.fk_without_index = fkNoIdx.map((c) => ({ file: c, count: fkCols.filter((x) => x === c).length }));
set('fk_cols_without_index', fkNoIdx.length, 'INFERRED', "grep -ioE '\\w+_id[^,]*references' supabase/migrations/*.sql ; compare with 'create index ... (col'", 'column-name based; composite/other-file indexes may exist; verify with pg_indexes');
let build = { status: 'NOT RUN', note: 'pass --build (requires installed node_modules and env vars)' };
if (DO_BUILD) {
  const t0 = Date.now(); const r = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8', timeout: 900000 });
  const dist = path.join(root, 'dist'); const chunks = [];
  if (r.status === 0 && fs.existsSync(dist)) for (const f of walk(dist)) if (/\.(js|css)$/.test(f)) { const b = fs.readFileSync(f); chunks.push({ file: path.relative(root, f).split(path.sep).join('/'), count: b.length, gz: zlib.gzipSync(b).length }); }
  chunks.sort((a, b) => b.count - a.count); OFF.largest_chunks = chunks;
  build = { status: r.status === 0 ? 'VERIFIED' : 'FAILED', note: `npm run build exit=${r.status} in ${Math.round((Date.now() - t0) / 1000)}s`, tail: (r.stdout + r.stderr).split('\n').slice(-12).join('\n') };
  set('build_total_js_kb', Math.round(chunks.filter((c) => c.file.endsWith('.js')).reduce((a, c) => a + c.count, 0) / 1024), r.status === 0 ? 'VERIFIED' : 'NOT RUN', 'npm run build && find dist -name "*.js" -exec cat {} + | wc -c');
  set('build_total_js_gz_kb', Math.round(chunks.filter((c) => c.file.endsWith('.js')).reduce((a, c) => a + c.gz, 0) / 1024), r.status === 0 ? 'VERIFIED' : 'NOT RUN', 'gzip -c each dist js | wc -c');
  set('build_largest_chunk_kb', chunks[0] ? Math.round(chunks[0].count / 1024) : 0, r.status === 0 ? 'VERIFIED' : 'NOT RUN', 'ls -S dist/assets/*.js | head -1 | xargs wc -c');
} else for (const id of ['build_total_js_kb', 'build_total_js_gz_kb', 'build_largest_chunk_kb']) set(id, 'n/a', 'NOT RUN', 'npm run build', build.note);

// ---------- E5 route -> test ----------
const tests = testFiles.map((f) => ({ f, s: txt(f), t: cls(f) }));
const routeRows = routes.map((r) => {
  const types = new Set(); const base = r.file ? path.basename(r.file).replace(/\.[jt]sx?$/, '') : null; const needle = r.path.replace(/\/:[^/]+.*$/, '/').replace(/\*$/, '');
  for (const t of tests) { const hitName = base && base !== 'index' && new RegExp('\\b' + base + '\\b').test(t.s); const hitPath = needle && needle !== '/' && needle !== '(index)' && t.s.includes(needle); if (hitName || hitPath) t.t.forEach((x) => types.add(x)); }
  return { ...r, core: CORE_RE.test(r.path + ' ' + r.comp + ' ' + r.file), types: [...types] };
});
const noTest = routeRows.filter((r) => !r.types.length), coreNoTest = noTest.filter((r) => r.core);
OFF.routes_without_test = noTest.map((r) => ({ file: r.path + (r.file ? ' -> ' + r.file : ''), count: r.core ? 2 : 1 }));
OFF.core_routes_without_test = coreNoTest.map((r) => ({ file: r.path + (r.file ? ' -> ' + r.file : ''), count: 1 }));
set('routes_without_any_test', noTest.length, routes.length ? 'INFERRED' : 'NOT RUN', 'route path or page component name not referenced by any *.test/*.spec file (audit.mjs) ; see route-test-map.csv', 'name-based linking; indirect coverage is not detected');
set('core_routes_without_test', coreNoTest.length, routes.length ? 'INFERRED' : 'NOT RUN', `same, restricted to /${CORE_RE.source}/i`);
set('routes_with_e2e', routeRows.filter((r) => r.types.includes('e2e')).length, routes.length ? 'INFERRED' : 'NOT RUN', 'route referenced in e2e-classified tests');
set('routes_with_a11y', routeRows.filter((r) => r.types.includes('a11y')).length, routes.length ? 'INFERRED' : 'NOT RUN', 'route referenced in axe-classified tests');
fs.writeFileSync(path.join(outDir, 'route-test-map.csv'), 'route,component,page_file,core,test_types,declared_in\n' + routeRows.map((r) => [r.path, r.comp, r.file, r.core, r.types.join('|') || 'NONE', r.declaredIn].join(',')).join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'tests-inventory.csv'), 'file,types\n' + tests.map((t) => `${R(t.f)},${[...t.t].join('|')}`).join('\n') + '\n');
const rlsT = tests.filter((t) => /rls|row.level|tenant.isolation|cross.tenant|other.tenant/i.test(t.s + R(t.f))).map((t) => t.f).concat(ALL.filter((f) => /supabase\/tests\/.*\.sql$/.test(R(f))));
set('rls_tenant_tests', new Set(rlsT).size, 'INFERRED', "grep -rliE 'rls|row.level|tenant.isolation|cross.tenant' tests e2e supabase/tests | wc -l");
const tbls = [...new Set([...migText.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?/gi)].map((m) => m[1].toLowerCase()))];
const rlsOn = new Set([...migText.matchAll(/alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?\s+enable\s+row\s+level\s+security/gi)].map((m) => m[1].toLowerCase()));
const noRls = tbls.filter((t) => !rlsOn.has(t)); OFF.tables_without_rls = noRls.map((t) => ({ file: t, count: 1 }));
set('tables_created', tbls.length, mig.length ? 'VERIFIED' : 'NOT RUN', "grep -ihE 'create table' supabase/migrations/*.sql | sort -u | wc -l", 'migration text only; not live DB state (dropped/renamed tables not tracked)');
set('tables_without_rls_in_migrations', noRls.length, mig.length ? 'INFERRED' : 'NOT RUN', "compare 'create table' vs 'enable row level security' names in supabase/migrations", 'verify against live DB: select relname from pg_class where relrowsecurity=false');
set('policies_in_migrations', (migText.match(/create\s+policy/gi) || []).length, 'VERIFIED', "grep -ihE 'create policy' supabase/migrations/*.sql | wc -l");
const contractFiles = ALL.filter((f) => /openapi|swagger|pact/i.test(R(f)) && !/node_modules/.test(f)).concat(tests.filter((t) => /webhook/i.test(t.s + R(t.f))).map((t) => t.f));
set('contract_webhook_tests_or_specs', new Set(contractFiles).size, 'INFERRED', "find . -iname '*openapi*' -o -iname '*pact*' ; grep -rli webhook tests e2e");
const loadFiles = ALL.filter((f) => /(^|\/)(k6|load|loadtest|load-tests|artillery)[^/]*/i.test(R(f)) || /\.k6\.|artillery\.ya?ml$|locustfile/i.test(R(f)));
set('load_test_files', loadFiles.length, 'VERIFIED', "find . -ipath '*k6*' -o -ipath '*artillery*' -o -name 'locustfile*' | wc -l");

// ---------- E6 governance ----------
const GREP_ALL = [...SRC, ...ALL.filter((f) => /\.(ya?ml|toml|json|md|sh)$/.test(f) && !/package-lock/.test(f))];
const bigText = GREP_ALL.map((f) => txt(f)).join('\n'); const cfgToml = txt(path.join(root, 'supabase/config.toml'));
const dead = [];
const refs = (h) => { const m = new Map(); for (const x of h.matchAll(/(?<=['"`])[\w-]+(?=['"`])|(?<=functions\/(?:v1\/)?)(?!v1\b)[\w-]+/g)) m.set(x[0], (m.get(x[0]) || 0) + 1); return m; };
const allRefs = refs(bigText);
for (const n of fnDirs) {
  const own = refs(ALL.filter((f) => R(f).startsWith(`supabase/functions/${n}/`)).map((f) => txt(f)).join('\n'));
  if ((allRefs.get(n) || 0) - (own.get(n) || 0) <= 0) dead.push({ file: n, count: 0, webhook: new RegExp(`\\[functions\\.${n}\\][^\\[]*verify_jwt\\s*=\\s*false`).test(cfgToml) });
}
OFF.edge_functions_unreferenced = dead.map((d) => ({ file: d.file + (d.webhook ? ' (verify_jwt=false: maybe external webhook)' : ''), count: 1 }));
set('edge_fn_unreferenced', dead.length, fnDirs.length ? 'INFERRED' : 'NOT RUN', "for n in $(ls supabase/functions | grep -v '^_'); do grep -rqE \"['\\\"/]$n['\\\"]\" src supabase --exclude-dir=$n || echo $n; done | wc -l", 'cron/pg_net/external callers (not in repo) are invisible; verify against function invocation logs before deleting');
const navFile = ALL.find((f) => /navAreas\.[jt]s$/.test(R(f)));
const areas = navFile ? [...txt(navFile).matchAll(/\bid:\s*['"]([\w-]+)['"]/g)].map((m) => m[1]) : [];
set('nav_areas_found', areas.length, navFile ? 'VERIFIED' : 'NOT RUN', navFile ? `grep -oE "id:\\s*['\\\"][a-z-]+" ${R(navFile)} | wc -l` : 'navAreas.ts not found', areas.join(', '));
set('codeowners_present', ALL.some((f) => /(^|\/)CODEOWNERS$/.test(R(f))) ? 1 : 0, 'VERIFIED', "ls CODEOWNERS .github/CODEOWNERS docs/CODEOWNERS 2>/dev/null | wc -l");
set('adr_dir_present', fs.existsSync(path.join(root, 'docs/adr')) || fs.existsSync(path.join(root, 'docs/decisions')) ? 1 : 0, 'VERIFIED', 'ls -d docs/adr docs/decisions 2>/dev/null | wc -l');
set('gitignore_present', fs.existsSync(path.join(root, '.gitignore')) ? 1 : 0, 'VERIFIED', 'test -f .gitignore');
const gi = txt(path.join(root, '.gitignore')); const missingIgnore = ['*.patch', '*.diff', '*.orig', '*.rej', '*.log', '.DS_Store', 'node_modules', 'dist', '.env'].filter((p) => !gi.includes(p));
set('gitignore_missing_patterns', missingIgnore.length, 'VERIFIED', "for p in '*.patch' '*.diff' '*.orig' '*.rej' '*.log' .DS_Store node_modules dist .env; do grep -qF \"$p\" .gitignore || echo $p; done | wc -l", missingIgnore.join(' '));
set('ci_workflows', ALL.filter((f) => /^\.github\/workflows\/.*\.ya?ml$/.test(R(f))).length, 'VERIFIED', 'ls .github/workflows/*.y*ml | wc -l');
set('lighthouse_config_present', ALL.some((f) => /lighthouserc|lighthouse-budget|budget\.json/i.test(R(f))) ? 1 : 0, 'VERIFIED', "find . -iname 'lighthouserc*' -o -iname '*budget*.json' | grep -v node_modules | wc -l");

// npm scripts
const scr = Object.keys(pkg.scripts || {}).filter((n) => /^(lint:|check:|a11y:|test|lint$|typecheck|build)/.test(n));
const scriptRuns = [];
for (const n of scr) {
  if (!RUN_SCRIPTS || n === 'build') { scriptRuns.push({ name: n, cmd: 'npm run ' + n, status: 'NOT RUN', exit: null, tail: RUN_SCRIPTS ? 'skipped (use --build)' : 'pass --run-scripts' }); continue; }
  const r = spawnSync('npm', ['run', n, '--silent'], { cwd: root, encoding: 'utf8', timeout: 300000 });
  scriptRuns.push({ name: n, cmd: 'npm run ' + n, status: r.status === 0 ? 'VERIFIED(pass)' : r.error ? 'NOT RUN(' + r.error.code + ')' : 'VERIFIED(fail)', exit: r.status, tail: (r.stdout + r.stderr).trim().split('\n').slice(-8).join('\n') });
}
set('npm_scripts_found', scr.length, 'VERIFIED', "node -e \"console.log(Object.keys(require('./package.json').scripts).filter(n=>/^(lint:|check:|a11y:)/.test(n)).length)\"", scr.join(', '));

// ---------- claims ----------
if (locRoot) for (const l of ['en', 'fa', 'es']) if (!M['locale_files_' + l]) set('locale_files_' + l, 0, 'VERIFIED', `ls ${locRoot}/${l} (absent)`, 'language directory/file does not exist');
const lv = (l) => M['locale_files_' + l]?.value;
const CLAIMS = [['text-[Npx]', 1791, 'text_px'], ['hex colors', 187, 'hex_colors'], ['en locale files', 83, 'locale_files_en'], ['fa locale files', 56, 'locale_files_fa'], ['es locale files', 24, 'locale_files_es'], ['pages without t(', 58, 'pages_without_t'], ['raw tables', 284, 'raw_tables'], ['stories', 10, 'stories'], ['components', 358, 'components'], ['visual tests', 9, 'tests_visual'], ['a11y/axe tests', 45, 'tests_a11y'], ['e2e tests', 59, 'tests_e2e'], ['routes', 507, 'routes'], ['migrations', 1023, 'migrations'], ['edge functions', 553, 'edge_functions']];
const claimRows = CLAIMS.map(([label, claimed, id]) => { const m = M[id]; const v = m?.value; const ok = typeof v === 'number'; const dev = ok && claimed ? Math.round(((v - claimed) / claimed) * 100) : null; return { label, claimed, id, actual: v ?? 'n/a', status: m?.status || 'NOT RUN', verdict: !ok ? 'NOT RUN' : Math.abs(dev) <= 15 ? 'CONFIRMED (±15%)' : dev > 0 ? `HIGHER by ${dev}%` : `LOWER by ${-dev}%`, cmd: m?.cmd || '' }; });

// ---------- rule-based findings (INFERRED priorities) ----------
const g = (id) => (typeof M[id]?.value === 'number' ? M[id].value : 0);
const FIND = [];
const add = (p, cost, title, ev, sug) => FIND.push({ p, cost, title, ev, sug });
if (g('tables_without_rls_in_migrations') > 0) add('P0', 'M', 'Tables without RLS in migrations', `tables_without_rls_in_migrations=${g('tables_without_rls_in_migrations')}`, 'Verify on live DB (pg_class.relrowsecurity); add RLS + tenant isolation tests');
if (g('core_routes_without_test') > 0) add('P0', 'M', 'Core routes without any test reference', `core_routes_without_test=${g('core_routes_without_test')}`, 'Add one e2e smoke + one axe test per core route (see core_routes_without_test list)');
if (M.rls_tenant_tests?.value === 0 && tbls.length) add('P0', 'M', 'No tenant-isolation tests found', 'rls_tenant_tests=0', 'pgTAP/Playwright cross-tenant read/write denial suite');
if (g('a11y_img_no_alt') + g('a11y_div_onclick') + g('a11y_icon_btn_no_name') > 0) add('P1', 'S', 'Static a11y violations', `img_no_alt=${g('a11y_img_no_alt')} div_onclick=${g('a11y_div_onclick')} icon_btn_no_name=${g('a11y_icon_btn_no_name')}`, 'Enable jsx-a11y as error on new code; fix by ratchet');
if (g('locale_missing_keys') > 0) add('P1', 'M', 'Missing translation keys across locales', `locale_missing_keys=${g('locale_missing_keys')}`, 'Gate: key parity for launch locales; others fall back with warn');
if (g('pages_without_t') > 0) add('P1', 'M', 'Pages without t(', `pages_without_t=${g('pages_without_t')}`, 'i18next/no-literal-string ratchet on pages');
if (g('rtl_physical_tsx_total') + g('rtl_physical_css') > 0) add('P1', 'M', 'Physical (non-logical) direction properties', `tsx=${g('rtl_physical_tsx_total')} css=${g('rtl_physical_css')}`, 'Codemod ml-/mr-/pl-/pr-/left-/right-/text-left → ms-/me-/ps-/pe-/start-/end-/text-start; ratchet');
if (g('a11y_outline_none') > g('a11y_focus_visible')) add('P1', 'S', 'outline-none outnumbers focus-visible', `outline_none=${g('a11y_outline_none')} focus_visible=${g('a11y_focus_visible')}`, 'Ensure every outline-none has a focus-visible replacement');
if (g('a11y_reduced_motion') === 0 && g('a11y_motion_usage') > 0) add('P1', 'S', 'Animations without prefers-reduced-motion handling', `motion_usage=${g('a11y_motion_usage')} reduced_motion=0`, 'Global reduced-motion CSS + motion-reduce: variants');
if (g('text_px') + g('hex_colors') + g('raw_palette') > 0) add('P2', 'L', 'Design-token debt', `text_px=${g('text_px')} hex=${g('hex_colors')} raw_palette=${g('raw_palette')}`, 'Ratchet first (wave 0); codemod to semantic tokens by area');
if (g('files_over_800_lines') > 0) add('P2', 'M', 'Files >800 lines', `files_over_800_lines=${g('files_over_800_lines')}`, 'Split by route/feature; lazy-load heavy panels');
if (g('select_star') + g('n_plus_one_candidates') + g('fk_cols_without_index') > 0) add('P2', 'M', 'Probable slow queries', `select_star=${g('select_star')} n+1=${g('n_plus_one_candidates')} fk_no_index=${g('fk_cols_without_index')}`, 'Validate with EXPLAIN / pg_stat_statements before changing');
if (g('root_junk_files') + g('root_unknown_dirs') > 0) add('P3', 'S', 'Repository root hygiene', `junk_files=${g('root_junk_files')} unknown_dirs=${g('root_unknown_dirs')}`, 'Review cleanup-suggested.sh (not executed), extend .gitignore');
if (!g('codeowners_present')) add('P3', 'S', 'No CODEOWNERS', 'codeowners_present=0', 'Adopt CODEOWNERS.suggested');
if (!g('lighthouse_config_present')) add('P2', 'S', 'No Lighthouse budget', 'lighthouse_config_present=0', 'Adopt configs/lighthouserc.json (warn first)');
if (g('edge_fn_unreferenced') > 0) add('P3', 'M', 'Edge functions with no in-repo callers', `edge_fn_unreferenced=${g('edge_fn_unreferenced')}`, 'Confirm with invocation logs, then archive');
FIND.sort((a, b) => a.p.localeCompare(b.p));

// ---------- emit ----------
const metricsOut = Object.fromEntries(Object.entries(M).map(([k, v]) => [k, v]));
const nr = Object.values(M).filter((m) => m.status === 'NOT RUN').length; const notRunPct = Math.round((nr / Object.keys(M).length) * 100);
fs.writeFileSync(path.join(outDir, 'audit.json'), JSON.stringify({ generatedAt: new Date().toISOString(), root, node: process.version, metrics: metricsOut, claims: claimRows, findings: FIND, scripts: scriptRuns, build, notRunPct }, null, 2));
const csv = ['category,rank,file,count'];
for (const [cat, arr] of Object.entries(OFF)) arr.slice(0, 50).forEach((o, i) => csv.push([cat, i + 1, `"${String(o.file).replace(/"/g, '""')}"`, o.count].join(',')));
fs.writeFileSync(path.join(outDir, 'top-offenders.csv'), csv.join('\n') + '\n');

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const tbl = (h, rows) => `| ${h.join(' | ')} |\n|${h.map(() => '---').join('|')}|\n` + rows.map((r) => `| ${r.map(esc).join(' | ')} |`).join('\n') + '\n';
const sec = (title, ids) => `\n### ${title}\n\n` + tbl(['metric', 'value', 'status', 'command', 'note'], ids.filter((i) => M[i]).map((i) => [i, M[i].value, M[i].status, '`' + M[i].cmd + '`', M[i].note]));
let md = `# QUALITY_AUDIT.md\n\n> Generated by \`node scripts/audit.mjs ${path.basename(root)}\` on ${new Date().toISOString()} (node ${process.version}). Root: \`${root}\`.\n> Status legend: VERIFIED = measured by this run (command shown) · INFERRED = heuristic/structure-based · NOT RUN = not executable here (reason in note).\n> هر عدد با دستور قابل‌بازتولید کنار آن آمده؛ ستون command معادل مستقل (grep/find) است.\n\n## ۱) ادعا ↔ واقعیت\n\n` + tbl(['claim', 'claimed', 'actual', 'verdict', 'status', 'command'], claimRows.map((r) => [r.label, r.claimed, r.actual, r.verdict, r.status, '`' + r.cmd + '`']));
md += '\n## ۲) مشاهدات (Observations)\n';
const groups = [['E0 اینوِنتری', ['src_files', 'pages', 'components', 'routes', 'tests_total', 'tests_unit', 'tests_e2e', 'tests_a11y', 'tests_visual', 'stories', 'migrations', 'edge_functions', 'root_files_total', 'root_junk_files', 'root_unknown_dirs']], ['E1 توکن‌ها', ['text_px', 'hex_colors', 'fn_colors', 'raw_palette', 'arb_shadow', 'arb_radius', 'arb_px', 'inline_style', 'raw_tables', 'datatable_uses']], ['E2 RTL و i18n', ['rtl_margin_padding', 'rtl_inset_left_right', 'rtl_border_lr', 'rtl_text_float', 'rtl_physical_tsx_total', 'rtl_physical_css', 'rtl_dir_icons', 'rtl_logical_used', 'fmt_tolocale_noarg', 'fmt_tofixed', 'fmt_currency_literal', 'fmt_date_manual', 'fmt_intl_used', 'hardcoded_jsx_text', 'hardcoded_props', 'pages_without_t', 'locale_root', 'locale_parse_errors', ...langs.map((l) => 'locale_files_' + l), 'locale_missing_keys', 'locale_extra_keys', 'locale_orphan_keys']], ['E3 دسترس‌پذیری', ['a11y_div_onclick', 'a11y_img_no_alt', 'a11y_input_no_label', 'a11y_icon_btn_no_name', 'a11y_small_target_cls', 'a11y_outline_none', 'a11y_focus_visible', 'a11y_reduced_motion', 'a11y_forced_colors', 'a11y_motion_usage']], ['E4 عملکرد', ['files_over_800_lines', 'lazy_imports', 'lazy_vs_pages_pct', 'heavy_deps', 'select_star', 'n_plus_one_candidates', 'fk_cols_without_index', 'build_total_js_kb', 'build_total_js_gz_kb', 'build_largest_chunk_kb']], ['E5 پوشش تست', ['routes_without_any_test', 'core_routes_without_test', 'routes_with_e2e', 'routes_with_a11y', 'rls_tenant_tests', 'tables_created', 'tables_without_rls_in_migrations', 'policies_in_migrations', 'contract_webhook_tests_or_specs', 'load_test_files']], ['E6 حاکمیت', ['edge_fn_unreferenced', 'nav_areas_found', 'codeowners_present', 'adr_dir_present', 'gitignore_present', 'gitignore_missing_patterns', 'ci_workflows', 'lighthouse_config_present']]];
for (const [t, ids] of groups) md += sec(t, ids);
md += '\n### npm scripts (E0/E3)\n\n' + (scriptRuns.length ? tbl(['script', 'command', 'status', 'exit', 'tail'], scriptRuns.map((s) => [s.name, '`' + s.cmd + '`', s.status, s.exit ?? '', s.tail])) : '_package.json has no matching scripts or not found._\n');
md += `\n### Build\n\n- status: **${build.status}** — ${build.note}\n`;
md += '\n## ۳) پیشنهادها (Proposals — rule-based, INFERRED)\n\n' + (FIND.length ? tbl(['priority', 'cost', 'finding', 'evidence', 'suggestion'], FIND.map((f) => [f.p, f.cost, f.title, f.ev, f.sug])) : '_no findings triggered._\n');
md += `\n## ۴) صداقت پوشش\n\n- metrics: ${Object.keys(M).length} · NOT RUN: ${nr} (${notRunPct}%)\n- نمره‌ی کلی: ${notRunPct < 20 ? 'مجاز است؛ gates در آستانه: ' + (() => { const th = { text_px: 0, hex_colors: 0, locale_missing_keys: 0, core_routes_without_test: 0, tables_without_rls_in_migrations: 0, a11y_img_no_alt: 0 }; const ok = Object.entries(th).filter(([k, v]) => g(k) <= v).length; return `${ok}/${Object.keys(th).length} (absolute-zero thresholds)`; })() : 'داده نمی‌شود (NOT RUN ≥ ۲۰٪)'}\n- فایل‌های جانبی: audit.json، top-offenders.csv، route-test-map.csv، tests-inventory.csv، locale-matrix.csv\n`;
fs.writeFileSync(path.join(outDir, 'QUALITY_AUDIT.md'), md);

// suggestions (never executed)
fs.writeFileSync(path.join(outDir, 'cleanup-suggested.sh'), '#!/usr/bin/env bash\n# SUGGESTION ONLY — generated, never executed by the audit. Review each line; every command is commented out.\nset -euo pipefail\n' + junkFiles.map((n) => `# git rm -- "${n}"   # or: mkdir -p .archive && git mv "${n}" .archive/`).join('\n') + '\n' + oddDirs.map((n) => `# review dir: ${n}/   (not in allowlist)`).join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'CODEOWNERS.suggested'), '# Suggested — replace TODO owners. Areas derived from ' + (navFile ? R(navFile) : 'NOT FOUND (navAreas.ts)') + '\n* @TODO/platform\n/supabase/migrations/ @TODO/backend\n/supabase/functions/ @TODO/backend\n/e2e/ @TODO/qa\n/.github/ @TODO/platform\n' + areas.map((a) => `/src/pages/${a}/ @TODO/${a}-owners\n/src/components/${a}/ @TODO/${a}-owners`).join('\n') + '\n');
console.log(`audit done → ${outDir}\nmetrics=${Object.keys(M).length} notRun=${nr} (${notRunPct}%) findings=${FIND.length}`);
