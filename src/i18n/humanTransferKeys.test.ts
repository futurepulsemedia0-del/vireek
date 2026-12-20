import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Json = { [k: string]: string | Json };
const LOCALES = ['en', 'ar', 'de', 'es', 'fa', 'fr', 'hi', 'ja', 'zh'] as const;
const flat = (o: Json, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [p + k]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const load = (l: string) => flat(JSON.parse(readFileSync(`src/locales/${l}/humanTransfer.json`, 'utf8')) as Json);
const ph = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((x) => x.replace(/\s/g, '')).sort();
const EN = load('en');

describe('humanTransfer locale files', () => {
  for (const l of LOCALES) {
    it(`${l} has exactly the keys of en, no empties, same placeholders`, () => {
      const F = load(l);
      expect(Object.keys(F).sort()).toEqual(Object.keys(EN).sort());
      for (const [k, v] of Object.entries(F)) {
        expect(v.trim(), `${l}:${k}`).not.toBe('');
        expect(ph(v), `${l}:${k}`).toEqual(ph(EN[k]));
      }
    });
  }
  it('every static t() key used by the UI exists', () => {
    const files = ['src/pages/BusinessProfilePage.tsx', 'src/pages/CsrDeskPage.tsx', 'src/components/live-calls/LiveCallCard.tsx'];
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\b(?:tHt|t)\('((?:badge|rules|forwarding)\.[a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((k) => !(k in EN))).toEqual([]);
  });
});
