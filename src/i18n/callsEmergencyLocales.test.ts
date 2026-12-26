import { describe, expect, it } from 'vitest';
import en from '@/locales/en/callsEmergency.json';
import es from '@/locales/es/callsEmergency.json';
import fr from '@/locales/fr/callsEmergency.json';
import de from '@/locales/de/callsEmergency.json';
import fa from '@/locales/fa/callsEmergency.json';
import ar from '@/locales/ar/callsEmergency.json';
import hi from '@/locales/hi/callsEmergency.json';
import ja from '@/locales/ja/callsEmergency.json';
import zh from '@/locales/zh/callsEmergency.json';

const LOCALES: Record<string, Record<string, string>> = { es, fr, de, fa, ar, hi, ja, zh };
const placeholders = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort().join(',');
const KEYS = ['detailBadge', 'filterOnly', 'column', 'pill', 'protectedFromDelete', 'notifiedPhone', 'notifiedTechnician', 'withTime'];

describe('callsEmergency locale files', () => {
  it('English has every key the Calls page uses', () => {
    expect(Object.keys(en).sort()).toEqual([...KEYS].sort());
  });
  for (const [lng, file] of Object.entries(LOCALES)) {
    it(`${lng}: same keys as English, no empty values, same placeholders`, () => {
      expect(Object.keys(file).sort()).toEqual(Object.keys(en).sort());
      for (const k of KEYS) {
        expect(file[k].trim().length > 0, `${lng}.${k}`).toBe(true);
        expect(placeholders(file[k]), `${lng}.${k}`).toBe(placeholders((en as Record<string, string>)[k]));
      }
    });
  }
  it('RTL languages isolate the phone number so it keeps its digit order', () => {
    for (const lng of ['fa', 'ar']) expect(LOCALES[lng].notifiedPhone).toContain('\u2066{{phone}}\u2069');
  });
});
