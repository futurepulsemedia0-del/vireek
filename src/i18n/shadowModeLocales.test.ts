// Key + placeholder parity of the shadowMode namespace across all 9 languages (source-level, no i18n boot).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SHADOW_EXTRA_RESOURCES } from './shadowModeLocales';

const src = readFileSync(`${process.cwd()}/src/i18n/shadowModeNamespace.ts`, 'utf8');
const block = (start: string, end: string) => src.slice(src.indexOf(start), src.indexOf(end));
const parse = (b: string) => Object.fromEntries([...b.matchAll(/^ {2}(\w+): '((?:[^'\\]|\\.)*)',?$/gm)].map((m) => [m[1], m[2]]));
const en = parse(block('const en = {', 'const es: typeof en'));
const es = parse(block('const es: typeof en', 'export const SHADOW_RESOURCES'));
const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

describe('shadowMode namespace parity', () => {
  it('parses a realistic English key set', () => { expect(Object.keys(en).length).toBeGreaterThanOrEqual(68); });
  for (const [lng, res] of [['es', es], ...Object.entries(SHADOW_EXTRA_RESOURCES)] as Array<[string, Record<string, string>]>) {
    it(`${lng}: same keys as English, none empty, same {{placeholders}}`, () => {
      expect(Object.keys(res).sort()).toEqual(Object.keys(en).sort());
      for (const k of Object.keys(en)) {
        expect(res[k].trim().length, `${lng}.${k}`).toBeGreaterThan(0);
        expect(ph(res[k]), `${lng}.${k} placeholders`).toBe(ph(en[k]));
      }
    });
    if (lng !== 'es') it(`${lng}: is genuinely translated (no more than a few strings identical to English)`, () => {
      const same = Object.keys(en).filter((k) => res[k] === en[k]);
      expect(same.length, same.join(',')).toBeLessThanOrEqual(2);
    });
  }
  it('keeps the product name and the estimate label contract in every language', () => {
    for (const res of Object.values(SHADOW_EXTRA_RESOURCES)) {
      expect(res.goLiveBtn).toContain('Sarah');
      expect(res.estimateLabel.length).toBeGreaterThan(10);
    }
  });
});
