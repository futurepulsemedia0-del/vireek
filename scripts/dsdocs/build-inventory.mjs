#!/usr/bin/env node
// Builds src/dsdocs/inventory.generated.json from the real source tree. `--check` fails if it is stale.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'src/dsdocs/inventory.generated.json');

export const RULES = [
  ['text-px', 'Arbitrary pixel text size', /\btext-\[\d+(\.\d+)?px\]/g],
  ['hex-class', 'Raw hex in a class', /-\[#[0-9a-fA-F]{3,8}\]/g],
  ['physical', 'Physical left/right utility', /(?<=["'`\s:])-?(ml|mr|pl|pr|left|right)-(\d|\[|px|auto)/g],
  ['raw-table', 'Raw <table> outside DataTable', /<table[\s>]/g],
  ['z-arbitrary', 'Arbitrary z-index', /\bz-\[\d+\]/g],
  ['radius', 'Arbitrary radius', /\brounded(-[a-z]+)?-\[\d+px\]/g],
  ['duration', 'Arbitrary duration', /\bduration-\[\d+m?s\]/g],
  ['transition-all', 'transition-all', /\btransition-all\b/g],
  ['blur', 'Backdrop blur', /\bbackdrop-blur/g],
  ['gradient', 'Tailwind gradient', /\bbg-gradient-to-/g],
];

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
const rel = (p) => relative(ROOT, p).replaceAll('\\', '/');

export function build() {
  const all = walk(join(ROOT, 'src')).sort();
  const sources = all.filter((p) => /\.tsx?$/.test(p) && !/\.(test|spec)\.tsx?$/.test(p) && !rel(p).startsWith('src/dsdocs/'));
  const text = new Map(sources.map((p) => [p, readFileSync(p, 'utf8')]));
  const stories = join(ROOT, '.storybook/stories/ui');

  const components = sources
    .filter((p) => rel(p).startsWith('src/components/ui/') && p.endsWith('.tsx'))
    .map((p) => {
      const name = basename(p, '.tsx');
      const importRe = new RegExp(`from ['"](@/components/ui|\\.|\\.\\./ui)/${name}['"]`);
      return {
        name,
        path: rel(p),
        usedBy: sources.filter((s) => s !== p && importRe.test(text.get(s))).length,
        test: existsSync(p.replace(/\.tsx$/, '.test.tsx')),
        story: existsSync(join(stories, `${name}.stories.tsx`)),
      };
    });

  const files = [];
  const hits = [];
  for (const [p, body] of text) {
    const path = rel(p);
    if (path.startsWith('src/components/ui/')) continue;
    body.split('\n').forEach((line, i) => {
      RULES.forEach(([, , re], r) => {
        const n = line.match(re)?.length ?? 0;
        if (!n) return;
        if (!files.includes(path)) files.push(path);
        hits.push([r, files.indexOf(path), i + 1, n]);
      });
    });
  }
  return { rules: RULES.map(([id, label]) => ({ id, label })), components, files, hits, scanned: text.size };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const next = `${JSON.stringify(build())}\n`;
  if (process.argv.includes('--check')) {
    if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== next) {
      console.error('Design-system inventory is stale. Run: npm run ds:inventory');
      process.exit(1);
    }
    console.log('Design-system inventory is up to date.');
  } else {
    writeFileSync(OUT, next);
    console.log(`Wrote ${rel(OUT)}`);
  }
}
