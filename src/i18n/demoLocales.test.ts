import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en/demo.json';

const LOCALES = ['ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'ja', 'zh'];
const dir = path.resolve(__dirname, '../locales');

type Flat = Record<string, string>;
function flatten(o: unknown, trail: string[] = [], out: Flat = {}): Flat {
  if (typeof o === 'string') out[trail.join('.')] = o;
  else if (Array.isArray(o)) o.forEach((v, i) => flatten(v, [...trail, String(i)], out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) flatten(v, [...trail, k], out);
  return out;
}
const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort().join(',');
const enFlat = flatten(en);

describe('demo namespace locales', () => {
  it('ships demo.json for all 9 locales', () => {
    for (const l of LOCALES) expect(readdirSync(path.join(dir, l))).toContain('demo.json');
  });
  for (const l of LOCALES.filter((x) => x !== 'en')) {
    const data = flatten(JSON.parse(readFileSync(path.join(dir, l, 'demo.json'), 'utf8')));
    it(`${l}: same keys as English, no empty values`, () => {
      expect(Object.keys(data).sort()).toEqual(Object.keys(enFlat).sort());
      expect(Object.entries(data).filter(([, v]) => v.trim() === '')).toEqual([]);
    });
    it(`${l}: interpolation placeholders match English`, () => {
      for (const [k, v] of Object.entries(enFlat)) expect(placeholders(data[k]), `${l}:${k}`).toBe(placeholders(v));
    });
    it(`${l}: is actually translated (differs from English for prose keys)`, () => {
      for (const k of ['chat.opening', 'voice.aiNotice', 'errors.rate_limited', 'errors.daily_cap']) expect(data[k], `${l}:${k}`).not.toBe(enFlat[k]);
    });
  }
  it('every error code the client maps has a message', () => {
    for (const c of ['rate_limited', 'daily_cap', 'stopped', 'unavailable', 'timeout', 'message_too_long', 'network', 'generic']) {
      expect(typeof enFlat[`errors.${c}`]).toBe('string');
    }
  });
});
