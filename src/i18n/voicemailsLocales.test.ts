import { describe, expect, it } from 'vitest';
import ar from '@/locales/ar/voicemails.json';
import de from '@/locales/de/voicemails.json';
import en from '@/locales/en/voicemails.json';
import es from '@/locales/es/voicemails.json';
import fa from '@/locales/fa/voicemails.json';
import fr from '@/locales/fr/voicemails.json';
import hi from '@/locales/hi/voicemails.json';
import ja from '@/locales/ja/voicemails.json';
import zh from '@/locales/zh/voicemails.json';
import page from '@/pages/VoicemailsPage.tsx?raw';

const LOCALES = { ar, de, es, fa, fr, hi, ja, zh } as Record<string, Record<string, string>>;
const placeholders = (s: string) => (s.match(/{{\s*\w+\s*}}/g) ?? []).sort().join('|');

describe('voicemails namespace', () => {
  for (const [lng, res] of Object.entries(LOCALES)) {
    it(`${lng} has exactly the English keys, no empty values, same placeholders`, () => {
      expect(Object.keys(res).sort()).toEqual(Object.keys(en).sort());
      for (const [k, v] of Object.entries(res)) {
        expect(v.trim(), `${lng}.${k}`).not.toBe('');
        expect(placeholders(v), `${lng}.${k}`).toBe(placeholders((en as Record<string, string>)[k]));
      }
    });
  }

  it('every static t() key used by the page exists in English', () => {
    const used = [...page.matchAll(/\bt\('([A-Za-z]+)'/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(20);
    for (const k of new Set(used)) expect(Object.keys(en), k).toContain(k);
  });

  it('English has no unused keys', () => {
    const used = new Set([...page.matchAll(/\bt\('([A-Za-z]+)'/g)].map((m) => m[1]));
    const dynamic = ['filterAll', 'filterUnheard'];
    for (const k of Object.keys(en)) expect(used.has(k) || dynamic.includes(k), `unused key ${k}`).toBe(true);
  });
});
