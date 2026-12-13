/* ------------------------------------------------------------------ */
/*  `callQueue` i18n namespace: the Priority Call Queue page.          */
/*  English is bundled; the other 8 languages are lazy chunks and      */
/*  fall back to English if a chunk fails to load.                     */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallQueue from '@/locales/en/callQueue.json';
import type { Tr } from '@/lib/callQueueI18n';

export const CALL_QUEUE_NS = 'callQueue';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callQueue.json', '!../locales/en/callQueue.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_QUEUE_NS)) {
  i18n.addResourceBundle('en', CALL_QUEUE_NS, enCallQueue, true, true);
}

async function loadCallQueueLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_QUEUE_NS)) return;
  const loader = loaders[`../locales/${base}/callQueue.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_QUEUE_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CALL_QUEUE_NS}" for "${base}"`, err);
  }
}

export function useCallQueueT() {
  const { t, i18n: instance } = useTranslation(CALL_QUEUE_NS, { useSuspense: false });
  useEffect(() => {
    void loadCallQueueLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCallQueueLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return {
    t: t as unknown as Tr,
    language: instance.language || 'en',
    exists: (key: string) => instance.exists(key, { ns: CALL_QUEUE_NS }),
  };
}
