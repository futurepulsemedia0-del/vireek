import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Keeps docs/cs/implementation-checklist.md honest. Reads source as text (no imports) so the
// document cannot drift from the code it describes.

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const steps = read('src/lib/gettingStarted.ts');
const api = read('src/lib/gettingStartedApi.ts');
const doc = read('docs/cs/implementation-checklist.md');

const stepKeys = [...steps.matchAll(/key: '([a-z_]+)', group:/g)].map((m) => m[1]);
const rows = doc.split('\n').filter((l) => l.startsWith('| `'));

describe('implementation checklist document', () => {
  it('finds the steps in the code', () => {
    expect(stepKeys.length).toBeGreaterThan(0);
  });

  it('has exactly one row per Getting Started step, and no extra rows', () => {
    const docKeys = rows.map((r) => r.split('|')[1].trim().replace(/`/g, ''));
    expect([...docKeys].sort()).toEqual([...stepKeys].sort());
  });

  it('gives every row a state, visibility, skip flag, two date cells and a gap cell', () => {
    for (const r of rows) {
      const cells = r.split('|').slice(1, -1).map((c) => c.trim());
      expect(cells, r).toHaveLength(7);
      expect(cells.every((c) => c.length > 0), r).toBe(true);
    }
  });

  it('names the table each detector reads', () => {
    for (const key of stepKeys) {
      const row = rows.find((r) => r.startsWith(`| \`${key}\``))!;
      const table = key === 'business_profile' ? 'business_profile'
        : key === 'phone_number' ? 'phone_numbers'
        : key === 'team' ? 'team_members'
        : key === 'customer' ? 'customers'
        : key === 'job' ? 'jobs'
        : key === 'price_book' ? 'price_book_items'
        : key === 'quote' ? 'quotes'
        : key === 'invoice' ? 'invoices'
        : key === 'integrations' ? 'integrations'
        : 'calls';
      expect(row, `${key} row must name ${table}`).toContain(`\`${table}\``);
      expect(api, `${table} is no longer read by fetchSignals`).toContain(`'${table}'`);
    }
  });

  it('skippable and owner-only flags match the code', () => {
    for (const key of stepKeys) {
      const block = steps.slice(steps.indexOf(`key: '${key}'`)).split('},')[0];
      const skippable = /skippable: true/.test(block);
      const ownerOnly = /ownerOnly: true/.test(block);
      const cells = rows.find((r) => r.startsWith(`| \`${key}\``))!.split('|').map((c) => c.trim());
      expect(cells[4], `${key} skippable`).toBe(skippable ? 'Yes' : 'No');
      expect(cells[3] === 'Owner only', `${key} owner-only`).toBe(ownerOnly);
    }
  });

  it('every GAP referenced in a row is defined in the gap list', () => {
    const defined = new Set([...doc.matchAll(/\*\*(GAP-\d+)[:.]/g)].map((m) => m[1]));
    for (const r of rows) {
      for (const g of r.match(/GAP-\d+/g) ?? []) expect(defined.has(g), `${g} undefined`).toBe(true);
    }
  });

  it('invents no dates: every date cell is a TODO(owner)', () => {
    for (const r of rows) {
      const cells = r.split('|').map((c) => c.trim());
      expect(cells[5]).toBe('TODO(owner)');
      expect(cells[6]).toBe('TODO(owner)');
    }
  });
});
