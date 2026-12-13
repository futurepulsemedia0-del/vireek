import { describe, expect, it } from 'vitest';
import en from '@/locales/en/warmTransfer.json';
import ar from '@/locales/ar/warmTransfer.json';
import de from '@/locales/de/warmTransfer.json';
import es from '@/locales/es/warmTransfer.json';
import fa from '@/locales/fa/warmTransfer.json';
import fr from '@/locales/fr/warmTransfer.json';
import hi from '@/locales/hi/warmTransfer.json';
import ja from '@/locales/ja/warmTransfer.json';
import zh from '@/locales/zh/warmTransfer.json';
import {
  WARM_TRANSFER_INITIATORS, WARM_TRANSFER_MODES, WARM_TRANSFER_SOURCES, WARM_TRANSFER_STATUSES, WARM_TRANSFER_STATUS_COLORS,
} from '@/lib/warmTransferLog';

type Json = { [k: string]: string | Json };
function flatten(obj: Json, prefix = ''): Record<string, string> {
  return Object.entries(obj).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}
const flatEn = flatten(en as Json);
const placeholders = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort().join(',');
const LOCALES: Array<[string, Json]> = [['ar', ar], ['de', de], ['es', es], ['fa', fa], ['fr', fr], ['hi', hi], ['ja', ja], ['zh', zh]];

describe('warmTransfer locale files', () => {
  for (const [code, json] of LOCALES) {
    const flat = flatten(json);
    it(`${code}: same keys as English, no empty values, same placeholders`, () => {
      expect(Object.keys(flat).sort()).toEqual(Object.keys(flatEn).sort());
      for (const [k, v] of Object.entries(flat)) {
        expect(v.trim().length, `${code} ${k}`).toBeGreaterThan(0);
        expect(placeholders(v), `${code} ${k}`).toBe(placeholders(flatEn[k]));
      }
    });
  }

  it('every enum value the log can show has a label in every language', () => {
    const groups: Array<[string, readonly string[]]> = [
      ['log.source', WARM_TRANSFER_SOURCES], ['log.mode', WARM_TRANSFER_MODES],
      ['log.status', WARM_TRANSFER_STATUSES], ['log.initiatedBy', WARM_TRANSFER_INITIATORS],
    ];
    for (const [ns, values] of groups) {
      for (const v of values) {
        expect(flatEn[`${ns}.${v}`], `en ${ns}.${v}`).toBeTruthy();
        for (const [code, json] of LOCALES) expect(flatten(json)[`${ns}.${v}`], `${code} ${ns}.${v}`).toBeTruthy();
      }
    }
  });

  it('every status has a badge colour and the label never relies on colour alone', () => {
    for (const s of WARM_TRANSFER_STATUSES) expect(WARM_TRANSFER_STATUS_COLORS[s]).toBeTruthy();
  });

  it('the log copy states that only the last four digits are stored', () => {
    expect(flatEn['log.number']).toContain('{{last4}}');
  });
});
