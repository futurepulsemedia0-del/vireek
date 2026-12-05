import { describe, expect, it } from 'vitest';
import en from '../../locales/en/cashConversion.json';
import fa from '../../locales/fa/cashConversion.json';

const flat = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');
const get = (o: Record<string, unknown>, path: string): string => path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown>)[k], o) as string;

describe('cashConversion locales', () => {
  it('fa and en have identical keys, no empty strings and identical {{variables}}', () => {
    expect(flat(fa).sort()).toEqual(flat(en).sort());
    for (const k of flat(en)) {
      expect(get(en, k).trim().length, k).toBeGreaterThan(0);
      expect(get(fa, k).trim().length, k).toBeGreaterThan(0);
      expect(vars(get(fa, k)), k).toBe(vars(get(en, k)));
    }
  });
  it('every action and reason code used by SQL has a translation', () => {
    for (const a of ['fix_rejection', 'resubmit', 'request_approval', 'call_ap_contact', 'escalate', 'draft_demand_letter_for_review']) expect(get(fa, `action.${a}`)).toBeTruthy();
    for (const r of ['rejected_unfixed', 'age_90_plus', 'age_60_plus', 'no_receipt_confirmation_15d', 'received_not_approved_15d', 'approved_unpaid_30d']) expect(get(fa, `reason.${r}`)).toBeTruthy();
  });
});
