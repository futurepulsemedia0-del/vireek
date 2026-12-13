import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '@/lib/i18n';
import { DISPOSITION_OUTCOMES, NOTE_MAX } from '@/lib/callDisposition';
import { DISPOSITION_ERROR_CODES } from '@/lib/callDisposition';

type Json = { [k: string]: string | Json };
const files = import.meta.glob('../locales/*/callDispositions.json', { eager: true, import: 'default' }) as Record<string, Json>;
const codes = LANGUAGES.map((l) => l.code);

function flatten(obj: Json, prefix = ''): Record<string, string> {
  return Object.entries(obj).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}
const load = (code: string) => {
  const f = files[`../locales/${code}/callDispositions.json`];
  if (!f) throw new Error(`Missing locales/${code}/callDispositions.json`);
  return flatten(f);
};
const placeholders = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((p) => p.replace(/\s/g, '')).sort();
const en = load('en');

describe('callDispositions namespace', () => {
  it('ships a file for every supported language', () => {
    for (const c of codes) expect(files[`../locales/${c}/callDispositions.json`], c).toBeTruthy();
  });

  it.each(codes.filter((c) => c !== 'en'))('%s has exactly the English keys, no empty values, same placeholders', (code) => {
    const other = load(code);
    expect(Object.keys(other).filter((k) => !(k in en)), 'extra keys').toEqual([]);
    expect(Object.keys(en).filter((k) => !(k in other)), 'missing keys').toEqual([]);
    for (const [key, value] of Object.entries(other)) {
      expect(value.trim(), `${code}:${key} is empty`).not.toBe('');
      expect(placeholders(value), `${code}:${key} placeholders`).toEqual(placeholders(en[key]));
    }
  });

  it('has a label and description for every outcome the rule table knows', () => {
    for (const o of DISPOSITION_OUTCOMES) {
      expect(en[`outcome.${o}.label`], o).toBeTruthy();
      expect(en[`outcome.${o}.description`], o).toBeTruthy();
    }
  });

  it('has a message for every error code the API can return', () => {
    for (const code of DISPOSITION_ERROR_CODES) expect(en[`errors.${code}`], code).toBeTruthy();
  });

  it('keeps the NOTE_MAX placeholder name used by the component', () => {
    expect(placeholders(en['errors.noteTooLong'])).toEqual(['{{max}}']);
    expect(NOTE_MAX).toBe(2000);
  });
});
