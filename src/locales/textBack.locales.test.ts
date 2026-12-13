import { describe, expect, it } from 'vitest';
import ar from './ar/textBack.json';
import de from './de/textBack.json';
import en from './en/textBack.json';
import es from './es/textBack.json';
import fa from './fa/textBack.json';
import fr from './fr/textBack.json';
import hi from './hi/textBack.json';
import ja from './ja/textBack.json';
import zh from './zh/textBack.json';

type Json = { [k: string]: string | Json };
const flat = (o: Json, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [p + k]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const ph = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((x) => x.replace(/\s/g, '')).sort();

const LOCALES: Record<string, Json> = { ar, de, es, fa, fr, hi, ja, zh } as Record<string, Json>;
const e = flat(en as Json);

describe('textBack namespace', () => {
  it.each(Object.entries(LOCALES))('%s has exactly the keys of en', (_l, json) => {
    expect(Object.keys(flat(json)).sort()).toEqual(Object.keys(e).sort());
  });
  it.each(Object.entries(LOCALES))('%s: no empty values and identical {{placeholders}}', (_l, json) => {
    for (const [k, v] of Object.entries(flat(json))) {
      expect(v.trim(), k).not.toBe('');
      expect(ph(v), k).toEqual(ph(e[k]));
    }
  });
  it('the opt-out keyword STOP is preserved in every locale that mentions the opt-out line', () => {
    for (const [l, json] of Object.entries(LOCALES)) expect(flat(json)['optOut.help'], l).toContain('STOP');
  });
});
