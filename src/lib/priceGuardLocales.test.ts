import { describe, expect, it } from 'vitest';
import en from '../locales/en/priceGuard.json';

const LOCALES = ['es', 'zh', 'hi', 'fr', 'de', 'ar', 'fa', 'ja'] as const;
const flat = (o: unknown, p = ''): Record<string, string> =>
  Object.entries(o as Record<string, unknown>).reduce<Record<string, string>>((acc, [k, v]) =>
    typeof v === 'string' ? { ...acc, [p + k]: v } : { ...acc, ...flat(v, `${p}${k}.`) }, {});
const slots = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

describe('priceGuard locales', () => {
  const base = flat(en);
  for (const lng of LOCALES) {
    it(`${lng} has every key, the same placeholders, and no empty text`, async () => {
      const mod = (await import(`../locales/${lng}/priceGuard.json`)).default;
      const got = flat(mod);
      expect(Object.keys(got).sort()).toEqual(Object.keys(base).sort());
      for (const [k, v] of Object.entries(got)) {
        expect(v.trim(), `${lng}.${k}`).not.toBe('');
        expect(slots(v), `${lng}.${k}`).toBe(slots(base[k]));
      }
      expect(got['messageInvalid'] ?? '').toBeTypeOf('string');
    });
  }
});
