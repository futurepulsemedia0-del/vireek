/* ------------------------------------------------------------------ */
/*  `capTable` i18n namespace for the staff cap table page.    */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a capTable.json simply falls back to English.             */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCapTable from '@/locales/en/capTable.json';

export const CAP_TABLE_NS = 'capTable';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/capTable.json', '!../locales/en/capTable.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CAP_TABLE_NS)) {
  i18n.addResourceBundle('en', CAP_TABLE_NS, enCapTable, true, true);
}

async function loadCapTableLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CAP_TABLE_NS)) return;
  const loader = loaders[`../locales/${base}/capTable.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CAP_TABLE_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CAP_TABLE_NS}" for "${base}"`, err);
  }
}

export function useCapTableT() {
  const { t, i18n: instance } = useTranslation(CAP_TABLE_NS, { useSuspense: false });
  useEffect(() => {
    void loadCapTableLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCapTableLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
