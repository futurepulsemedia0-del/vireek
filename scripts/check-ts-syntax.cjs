// Fails (exit 1) when any .ts/.tsx file has a SYNTAX error. Catches truncated or garbled files that bundlers may hide.
// Usage: node scripts/check-ts-syntax.cjs [dir ...]   (default: src supabase e2e scripts)
const ts = require('typescript');
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ['src', 'supabase', 'e2e', 'scripts'];
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);
const bad = [];
let scanned = 0;

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      scanned++;
      const r = ts.transpileModule(fs.readFileSync(p, 'utf8'), {
        fileName: p,
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022 },
      });
      const d = (r.diagnostics || []).find((x) => x.category === ts.DiagnosticCategory.Error);
      if (d) {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        bad.push(`${path.relative(root, p)}:${pos.line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 80)}`);
      }
    }
  }
}

targets.forEach((t) => walk(path.join(root, t)));
console.log(`scanned ${scanned} files, ${bad.length} with syntax errors`);
if (bad.length) console.log(bad.join('\n'));
process.exit(bad.length ? 1 : 0);
