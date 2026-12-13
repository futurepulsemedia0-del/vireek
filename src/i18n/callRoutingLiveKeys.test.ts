import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en/callRoutingLive.json';
import { TARGET_LOCALES } from './callRoutingLiveLocales';

type Json = { [k: string]: string | Json };
const flat = (o: Json, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [`${p}${k}`]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const E = flat(en as Json);
const placeholders = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((x) => x.replace(/\s/g, '')).sort();

describe('callRoutingLive locale files', () => {
  for (const lng of TARGET_LOCALES) {
    it(`${lng}: same keys and placeholders as en, nothing empty`, async () => {
      const mod = (await import(`../locales/${lng}/callRoutingLive.json`)).default as Json;
      const L = flat(mod);
      expect(Object.keys(L).sort()).toEqual(Object.keys(E).sort());
      for (const [k, v] of Object.entries(L)) {
        expect(v.trim(), `${lng}:${k}`).not.toBe('');
        expect(placeholders(v), `${lng}:${k}`).toEqual(placeholders(E[k]));
      }
    });
  }

  it('every static t() key used by the new UI exists in en', () => {
    const files = [
      'src/components/call-routing/AfterHoursWindowEditor.tsx',
      'src/components/call-routing/LiveModePanel.tsx',
      'src/pages/CallRoutingPage.tsx',
    ];
    const used = new Set<string>();
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    }
    const missing = [...used].filter((k) => !(k in E));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(15);
  });

  it('every dynamic key family resolves (modes, window errors, error keys)', () => {
    for (const m of ['off', 'shadow', 'live']) {
      expect(E[`live.mode.${m}.name`], m).toBeTruthy();
      expect(E[`live.mode.${m}.hint`], m).toBeTruthy();
      expect(E[`mode.${m}`], m).toBeTruthy();
    }
    for (const c of ['noDays', 'sameTime', 'badTime']) expect(E[`window.error.${c}`], c).toBeTruthy();
    expect(E['error.invalidConfig']).toBeTruthy();
    expect(E['error.liveNeedsPublished']).toBeTruthy();
  });
});
