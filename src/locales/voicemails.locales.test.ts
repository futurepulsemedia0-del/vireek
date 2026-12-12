import { describe, expect, it } from 'vitest';
import ar from './voicemails/ar.json';
import de from './voicemails/de.json';
import en from './voicemails/en.json';
import es from './voicemails/es.json';
import fa from './voicemails/fa.json';
import fr from './voicemails/fr.json';
import hi from './voicemails/hi.json';
import ja from './voicemails/ja.json';
import zh from './voicemails/zh.json';

type Tree = { [k: string]: string | Tree };
const flat = (o: Tree, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = p ? `${p}.${k}` : k;
    return typeof v === 'string' ? { ...acc, [key]: v } : { ...acc, ...flat(v, key) };
  }, {});

const base = flat(en as Tree);
const locales: Record<string, Tree> = { ar, de, es, fa, fr, hi, ja, zh } as Record<string, Tree>;

describe('voicemails i18n parity', () => {
  it('English has no empty strings', () => {
    for (const [k, v] of Object.entries(base)) expect(v.trim().length, k).toBeGreaterThan(0);
  });
  for (const [lng, tree] of Object.entries(locales)) {
    it(`${lng} has exactly the English keys, no empty values, and keeps {{n}} placeholders`, () => {
      const f = flat(tree);
      expect(Object.keys(f).sort()).toEqual(Object.keys(base).sort());
      for (const [k, v] of Object.entries(f)) {
        expect(v.trim().length, `${lng}:${k}`).toBeGreaterThan(0);
        expect(v.includes('{{n}}'), `${lng}:${k}`).toBe(base[k].includes('{{n}}'));
      }
    });
  }
});
