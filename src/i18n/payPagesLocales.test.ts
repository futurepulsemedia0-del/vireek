import { describe, expect, it } from 'vitest';
import { LOCALE_CODES } from './locales.config';
import en from '@/locales/en/payPages.json';

const files = import.meta.glob('../locales/*/payPages.json', { eager: true, import: 'default' }) as Record<string, Record<string, string>>;
const placeholders = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('payPages translations', () => {
  it.each(LOCALE_CODES)('%s has every key and the same placeholders', (code) => {
    const messages = files[`../locales/${code}/payPages.json`];
    expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) {
      expect(messages[key].trim()).not.toBe('');
      expect(placeholders(messages[key])).toEqual(placeholders(value));
    }
  });
});
