import { describe, expect, it } from 'vitest';
import en from './en/callRoutingLive.json';
import ar from './ar/callRoutingLive.json';
import de from './de/callRoutingLive.json';
import es from './es/callRoutingLive.json';
import fa from './fa/callRoutingLive.json';
import fr from './fr/callRoutingLive.json';
import hi from './hi/callRoutingLive.json';
import ja from './ja/callRoutingLive.json';
import zh from './zh/callRoutingLive.json';

const flat = (o: unknown, p = ''): Record<string, string> =>
  o && typeof o === 'object'
    ? Object.assign({}, ...Object.entries(o as Record<string, unknown>).map(([k, v]) => flat(v, p ? `${p}.${k}` : k)))
    : { [p]: String(o) };
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

const locales = { ar, de, es, fa, fr, hi, ja, zh } as const;
const base = flat(en);

describe('callRoutingLive locales', () => {
  for (const [code, json] of Object.entries(locales)) {
    const f = flat(json);
    it(`${code} has exactly the keys of en`, () => {
      expect(Object.keys(f).sort()).toEqual(Object.keys(base).sort());
    });
    it(`${code} keeps every {{placeholder}} and has no empty value`, () => {
      for (const k of Object.keys(base)) {
        expect(placeholders(f[k]), `${code}:${k}`).toBe(placeholders(base[k]));
        expect(f[k].trim().length, `${code}:${k}`).toBeGreaterThan(0);
      }
    });
  }
});
