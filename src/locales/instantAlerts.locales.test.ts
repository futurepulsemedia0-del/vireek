import { describe, expect, it } from 'vitest';
import { RINGER_TYPES } from '@/lib/alertRinger';
import ar from './ar/instantAlerts.json';
import de from './de/instantAlerts.json';
import en from './en/instantAlerts.json';
import es from './es/instantAlerts.json';
import fa from './fa/instantAlerts.json';
import fr from './fr/instantAlerts.json';
import hi from './hi/instantAlerts.json';
import ja from './ja/instantAlerts.json';
import zh from './zh/instantAlerts.json';

type Tree = { [k: string]: string | Tree };
const flat = (o: Tree, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [`${p}${k}`]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const E = flat(en as Tree);
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

describe('instantAlerts locales', () => {
  for (const [name, bundle] of Object.entries({ ar, de, es, fa, fr, hi, ja, zh })) {
    const L = flat(bundle as Tree);
    it(`${name}: same keys as en`, () => {
      expect(Object.keys(L).sort()).toEqual(Object.keys(E).sort());
    });
    it(`${name}: no empty values, identical {{placeholders}}, translated`, () => {
      for (const k of Object.keys(E)) {
        expect(L[k]?.trim().length, k).toBeGreaterThan(0);
        expect(placeholders(L[k]), k).toBe(placeholders(E[k]));
        expect(L[k], `${name}.${k} still English`).not.toBe(E[k]);
      }
    });
  }
  it('every alert type the ringer handles has a label', () => {
    for (const t of RINGER_TYPES) expect(E[`type.${t}`], t).toBeTruthy();
  });
});
