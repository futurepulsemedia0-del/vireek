// node --test scripts/compliance/state-ai-laws.test.mjs
// Keeps docs/compliance/state-ai-laws.md honest: cited code locations must exist and legal cells must stay TODO(counsel).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOC = readFileSync(join(ROOT, 'docs/compliance/state-ai-laws.md'), 'utf8');

const locRows = [...DOC.matchAll(/^\| `([^`]+?):(\d+)` \| `([^`]+)` \|/gm)].map((m) => ({ file: m[1], line: Number(m[2]), symbol: m[3] }));
const section = (title) => DOC.split(/^## /m).find((s) => s.startsWith(title)) ?? '';

describe('state-ai-laws.md', () => {
  it('lists code locations', () => assert.ok(locRows.length >= 12));
  for (const r of locRows) {
    it(`${r.file}:${r.line} contains ${r.symbol}`, () => {
      const p = join(ROOT, r.file);
      assert.ok(existsSync(p), `missing file ${r.file}`);
      const lines = readFileSync(p, 'utf8').split('\n');
      const near = lines.slice(Math.max(0, r.line - 4), r.line + 3).join('\n');
      assert.ok(near.includes(r.symbol), `symbol "${r.symbol}" not within 3 lines of ${r.line}`);
    });
  }
  it('every state matrix row carries TODO(counsel)', () => {
    const rows = section('2. State matrix').split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| State |') && !l.startsWith('|---'));
    assert.ok(rows.length >= 7);
    for (const r of rows) assert.match(r, /TODO\(counsel\)/);
  });
  it('states it is not legal advice and makes no compliance claim', () => {
    assert.match(DOC, /not legal advice/i);
    assert.ok(!/\bis compliant\b|\bfully compliant\b|\bcompliance guaranteed\b/i.test(DOC));
  });
  it('every linked local doc exists', () => {
    for (const m of DOC.matchAll(/\]\((\.\.?\/[^)#]+)\)/g)) assert.ok(existsSync(resolve(ROOT, 'docs/compliance', m[1])), m[1]);
  });
});
