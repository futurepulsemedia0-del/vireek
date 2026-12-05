import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blockText, methodologyFilename, parseInline, parseMethodology, plain } from './markdown';

const RAW = readFileSync('docs/methodology/outcome-verification.md', 'utf8');

describe('methodology parser', () => {
  const doc = parseMethodology(RAW);
  it('reads the front matter', () => {
    expect(doc.meta.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(doc.meta.status).toBeTruthy();
    expect(doc.meta.rule_version).toBe('rp-rules-v1');
  });
  it('lists the version history and its newest entry matches the front matter', () => {
    expect(doc.history.length).toBeGreaterThan(0);
    expect(doc.history[doc.history.length - 1].version).toBe(doc.meta.version);
  });
  it('has every section the paper promises', () => {
    const h2 = doc.blocks.filter((b) => b.type === 'h2').map((b) => plain((b as { inline: never[] }).inline));
    for (const s of ['Definitions', 'Evidence types', 'Ledger design', 'Limits', 'Known biases', 'Version history']) expect(h2.some((t) => t.includes(s)), s).toBe(true);
  });
  it('parses inline markup without leaking markers', () => {
    expect(parseInline('a **b** `c`')).toEqual([{ kind: 'text', text: 'a ' }, { kind: 'bold', text: 'b' }, { kind: 'text', text: ' ' }, { kind: 'code', text: 'c' }]);
    for (const b of doc.blocks) for (const t of blockText(b)) { expect(t).not.toContain('**'); expect(t).not.toContain('`'); }
  });
  it('never emits HTML from the source (data only)', () => {
    const d = parseMethodology('# T\n\n<script>alert(1)</script> text');
    expect(JSON.stringify(d.blocks)).toContain('<script>'); // kept as inert text; the page renders text nodes only
  });
  it('builds a safe filename', () => {
    expect(methodologyFilename('1.2.0')).toBe('vireek-outcome-verification-v1.2.0.pdf');
    expect(methodologyFilename('../x')).not.toContain('/');
  });
  it('keeps unapproved placeholders visible', () => {
    expect(RAW).toContain('TODO(owner)');
    expect(RAW).toMatch(/Not independently audited/);
  });
});
