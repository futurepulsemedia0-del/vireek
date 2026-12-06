/* ------------------------------------------------------------------ */
/*  `competitorWatch` i18n namespace for the staff competitor watch.  */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a competitorWatch.json simply falls back to English.      */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCompetitorWatch from '@/locales/en/competitorWatch.json';

export const COMPETITOR_WATCH_NS = 'competitorWatch';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/competitorWatch.json', '!../locales/en/competitorWatch.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', COMPETITOR_WATCH_NS)) {
  i18n.addResourceBundle('en', COMPETITOR_WATCH_NS, enCompetitorWatch, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, COMPETITOR_WATCH_NS)) return;
  const loader = loaders[`../locales/${base}/competitorWatch.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, COMPETITOR_WATCH_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${COMPETITOR_WATCH_NS}" for "${base}"`, err);
  }
}

export function useCompetitorWatchT() {
  const { t, i18n: instance } = useTranslation(COMPETITOR_WATCH_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
