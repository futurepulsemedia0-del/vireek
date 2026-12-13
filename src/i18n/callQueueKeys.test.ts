import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en/callQueue.json';
import ar from '@/locales/ar/callQueue.json';
import de from '@/locales/de/callQueue.json';
import es from '@/locales/es/callQueue.json';
import fa from '@/locales/fa/callQueue.json';
import fr from '@/locales/fr/callQueue.json';
import hi from '@/locales/hi/callQueue.json';
import ja from '@/locales/ja/callQueue.json';
import zh from '@/locales/zh/callQueue.json';
import { OUTCOME_META, REASON_META } from '@/lib/callQueue';
import { ageLabel, factorLabel, sendErrorMessage, type Tr } from '@/lib/callQueueI18n';
import { FRIENDLY } from '../../supabase/functions/_shared/callQueue/smsSend';

type Json = { [k: string]: string | Json };
const flat = (o: Json, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [p + k]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const E = flat(en as Json);
const ph = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((x) => x.replace(/\s/g, '')).sort();

describe('callQueue locale files', () => {
  for (const [name, bundle] of [['ar', ar], ['de', de], ['es', es], ['fa', fa], ['fr', fr], ['hi', hi], ['ja', ja], ['zh', zh]] as const) {
    it(`${name}: exactly the keys of en, no empties, same {{placeholders}}`, () => {
      const L = flat(bundle as Json);
      expect(Object.keys(L).sort()).toEqual(Object.keys(E).sort());
      for (const k of Object.keys(E)) {
        expect(L[k].trim(), `${name}:${k}`).not.toBe('');
        expect(ph(L[k]), `${name}:${k}`).toEqual(ph(E[k]));
      }
    });
    it(`${name}: is actually translated (most strings differ from English)`, () => {
      const L = flat(bundle as Json);
      const same = Object.keys(E).filter((k) => L[k] === E[k]);
      expect(same.length / Object.keys(E).length).toBeLessThan(0.1);
    });
  }
});

describe('callQueue keys cover the code', () => {
  it('has a label for every reason, outcome and tier the engine can produce', () => {
    for (const r of Object.keys(REASON_META)) expect(E[`reason.${r}`], r).toBeTruthy();
    for (const o of Object.keys(OUTCOME_META)) expect(E[`outcome.${o}`], o).toBeTruthy();
    for (const t of ['now', 'today', 'soon']) expect(E[`tier.${t}`], t).toBeTruthy();
    for (const g of ['reached', 'couldNot', 'closeOut']) expect(E[`group.${g}`], g).toBeTruthy();
  });

  it('has a message for every refusal code the edge function can return', () => {
    for (const code of Object.keys(FRIENDLY)) expect(E[`sendError.${code}`], code).toBeTruthy();
  });

  it('every static t() key used by the page exists', () => {
    const src = readFileSync('src/pages/CallQueuePage.tsx', 'utf8');
    const used = new Set<string>();
    for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/\bt\(`([a-zA-Z0-9_.]+)\.\$\{/g)) used.add(`${m[1]}.`);
    const missing = [...used].filter((k) => (k.endsWith('.') ? !Object.keys(E).some((e) => e.startsWith(k)) : !(k in E)));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(30);
  });

  it('the page has no leftover hardcoded English UI strings', () => {
    const src = readFileSync('src/pages/CallQueuePage.tsx', 'utf8');
    for (const s of ['Loading your queue', 'Next call', 'Log outcome', 'Send text', 'Optional note', 'Use my Messages app', 'Revenue in queue', 'Could not save the outcome']) {
      expect(src.includes(s), s).toBe(false);
    }
  });
});

describe('factorLabel / ageLabel / sendErrorMessage', () => {
  const t: Tr = (key, o) => `T:${key}${o ? JSON.stringify(o) : ''}`;

  it('every English factor label the engine emits is translatable', () => {
    const src = readFileSync('src/lib/callQueue.ts', 'utf8');
    const fixed = [...src.matchAll(/label: '([^'$]+)', points/g)].map((m) => m[1]);
    expect(fixed.length).toBeGreaterThan(10);
    for (const label of fixed) expect(factorLabel(t, label), label).toMatch(/^T:/);
    for (const r of Object.values(REASON_META)) expect(factorLabel(t, r.label)).toMatch(/^T:reason\./);
  });
  it('template factor labels carry their number', () => {
    expect(factorLabel(t, '3d overdue')).toBe('T:factor.overdue{"n":3}');
    expect(factorLabel(t, '1 prior attempt')).toBe('T:factor.priorAttempts{"n":1}');
    expect(factorLabel(t, '2 prior attempts')).toBe('T:factor.priorAttempts{"n":2}');
    expect(factorLabel(t, '2 more open reason(s)')).toBe('T:factor.moreReasons{"n":2}');
  });
  it('unknown labels fall back to the original text', () => {
    expect(factorLabel(t, 'Brand new factor')).toBe('Brand new factor');
  });
  it('ageLabel maps m/h/d and leaves anything else alone', () => {
    expect(ageLabel(t, '5m ago')).toBe('T:age.minutes{"n":5}');
    expect(ageLabel(t, '3h ago')).toBe('T:age.hours{"n":3}');
    expect(ageLabel(t, '12d ago')).toBe('T:age.days{"n":12}');
    expect(ageLabel(t, 'yesterday')).toBe('yesterday');
  });
  it('sendErrorMessage prefers a translated reason, then the raw message, then the fallback', () => {
    const has = (k: string) => k === 'sendError.OPTED_OUT';
    expect(sendErrorMessage(t, has, Object.assign(new Error('raw'), { reason: 'OPTED_OUT' }))).toBe('T:sendError.OPTED_OUT');
    expect(sendErrorMessage(t, has, Object.assign(new Error('raw'), { reason: 'NEW_CODE' }))).toBe('raw');
    expect(sendErrorMessage(t, has, 'weird')).toBe('T:toast.sendError');
    expect(sendErrorMessage(t, has, null)).toBe('T:toast.sendError');
  });
});
