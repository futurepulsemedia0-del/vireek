// node --test scripts/ai-governance/gen-model-cards.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BEGIN, END, CARD_VENDORS, CARDS_DIR, REQUIRED_HEADINGS,
  maskComments, extractConfig, verifyFacts, mergeCard, mergeIndex, computeModel, run, renderSkeleton,
} from './gen-model-cards.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const quiet = { log() {}, error() {} };

describe('maskComments', () => {
  it('keeps length and every newline so line numbers stay true', () => {
    const src = 'a // x\nb /* y\nz */ c\nconst u = "https://h.io"; // t';
    const out = maskComments(src);
    assert.equal(out.length, src.length);
    assert.equal(out.split('\n').length, src.split('\n').length);
    assert.ok(out.includes('https://h.io'));
    assert.ok(!out.includes('// t'));
  });
});

describe('extractConfig', () => {
  const vendor = { hostRe: /example\.com/, envRe: /^EX_/ };
  it('reads default model, env names, hosts and timeouts; ignores comments and other vendors', () => {
    const src = `// https://example.com/ignored\nconst DEFAULT_MODEL = "m-1";\nconst k = Deno.env.get("EX_KEY"); Deno.env.get("OTHER_KEY");\nfetch("https://api.example.com/v1"); fetch("https://other.org");\nconst t = req.timeoutMs ?? 12_000;`;
    const c = extractConfig(src, vendor);
    assert.deepEqual(c.models, [{ name: 'DEFAULT_MODEL', value: 'm-1' }]);
    assert.deepEqual(c.envs, ['EX_KEY']);
    assert.deepEqual(c.hosts, ['api.example.com']);
    assert.deepEqual(c.timeouts, [12000]);
  });
  it('captures env fallback models', () => {
    const c = extractConfig('const m = Deno.env.get("EX_MODEL") ?? "x-2";', vendor);
    assert.deepEqual(c.models, [{ name: 'EX_MODEL', value: 'x-2' }]);
  });
});

describe('verifyFacts', () => {
  const files = { 'a.ts': 'line1\nneedle here\n' };
  const read = (f) => files[f] ?? null;
  it('resolves a present pattern with its line', () => {
    const r = verifyFacts([{ text: 't', file: 'a.ts', re: 'needle' }], read);
    assert.equal(r.ok[0].line, 2);
  });
  it('reports a missing pattern or file instead of passing', () => {
    const r = verifyFacts([{ text: 't', file: 'a.ts', re: 'gone' }, { text: 't', file: 'b.ts', re: 'x' }], read);
    assert.equal(r.broken.length, 2);
  });
  it('supports the (?i) prefix', () => {
    assert.equal(verifyFacts([{ text: 't', file: 'a.ts', re: '(?i)NEEDLE' }], read).ok.length, 1);
  });
});

describe('merge', () => {
  const model = computeModel(ROOT);
  const card = model.cards.find((c) => c.vendor.id === 'groq');
  it('keeps human text outside the markers and replaces the generated block', () => {
    const base = renderSkeleton(card).replace('TODO(owner) |\n| Approved', 'Jane Doe |\n| Approved');
    const stale = base.replace(/(<!-- BEGIN GENERATED:scan -->)[\s\S]*?(<!-- END GENERATED:scan -->)/, '$1\nOLD\n$2');
    const merged = mergeCard(stale, card);
    assert.ok(merged.includes('Jane Doe'));
    assert.ok(!merged.includes('\nOLD\n'));
  });
  it('refuses to guess when markers are damaged', () => {
    assert.equal(mergeCard('# x\nno markers', card), null);
    assert.equal(mergeIndex("no markers", model), null);
  });
});

describe('real repository', () => {
  const model = computeModel(ROOT);
  it('has no broken anchored facts and every detected provider has a card', () => {
    assert.deepEqual(model.errors, []);
  });
  it('--check passes on the committed cards (idempotent)', () => {
    assert.equal(run(['--check'], ROOT, quiet), 0);
  });
  for (const v of CARD_VENDORS) {
    it(`card ${v.slug}: markers, headings and TODO tags present, no invented placeholders`, () => {
      const p = join(ROOT, CARDS_DIR, `${v.slug}.md`);
      assert.ok(existsSync(p));
      const t = readFileSync(p, 'utf8');
      assert.ok(t.includes(BEGIN) && t.includes(END));
      for (const h of REQUIRED_HEADINGS) assert.ok(t.includes(h), h);
      assert.match(t, /TODO\(owner\)/);
      assert.match(t, /TODO\(counsel\)/);
      assert.ok(!/\b(lorem|TBD|xxx)\b/i.test(t));
    });
  }
  it('the Vapi card never states an STT provider', () => {
    const t = readFileSync(join(ROOT, CARDS_DIR, 'vapi.md'), 'utf8');
    assert.ok(!/deepgram|assemblyai|whisper/i.test(t));
  });
});
