/* ------------------------------------------------------------------ */
/*  `callDispositions` i18n namespace (call outcome panel + Analytics  */
/*  breakdown). English is bundled (fallback); every other language is */
/*  its own chunk, fetched the first time it is selected.              */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallDispositions from '@/locales/en/callDispositions.json';

export const CALL_DISPOSITIONS_NS = 'callDispositions';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callDispositions.json', '!../locales/en/callDispositions.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_DISPOSITIONS_NS)) {
  i18n.addResourceBundle('en', CALL_DISPOSITIONS_NS, enCallDispositions, true, true);
}

async function loadCallDispositionsLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_DISPOSITIONS_NS)) return;
  const loader = loaders[`../locales/${base}/callDispositions.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_DISPOSITIONS_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CALL_DISPOSITIONS_NS}" for "${base}"`, err);
  }
}

export function useCallDispositionsT() {
  const { t, i18n: instance } = useTranslation(CALL_DISPOSITIONS_NS, { useSuspense: false });
  useEffect(() => {
    void loadCallDispositionsLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCallDispositionsLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
