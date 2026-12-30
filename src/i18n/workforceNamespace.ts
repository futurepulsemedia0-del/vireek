/* ------------------------------------------------------------------ */
/*  `workforce` i18n namespace for /dashboard/workforce.    */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a workforce.json simply falls back to English.             */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enWorkforce from '@/locales/en/workforce.json';

export const WORKFORCE_NS = 'workforce';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/workforce.json', '!../locales/en/workforce.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', WORKFORCE_NS)) {
  i18n.addResourceBundle('en', WORKFORCE_NS, enWorkforce, true, true);
}

async function loadWorkforceLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, WORKFORCE_NS)) return;
  const loader = loaders[`../locales/${base}/workforce.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, WORKFORCE_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${WORKFORCE_NS}" for "${base}"`, err);
  }
}

export function useWorkforceT() {
  const { t, i18n: instance } = useTranslation(WORKFORCE_NS, { useSuspense: false });
  useEffect(() => {
    void loadWorkforceLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadWorkforceLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
