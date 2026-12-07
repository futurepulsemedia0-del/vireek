/* ------------------------------------------------------------------ */
/*  `decisionLog` i18n namespace for the staff decision log page.    */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a decisionLog.json simply falls back to English.             */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enDecisionLog from '@/locales/en/decisionLog.json';

export const DECISION_LOG_NS = 'decisionLog';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/decisionLog.json', '!../locales/en/decisionLog.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', DECISION_LOG_NS)) {
  i18n.addResourceBundle('en', DECISION_LOG_NS, enDecisionLog, true, true);
}

async function loadDecisionLogLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, DECISION_LOG_NS)) return;
  const loader = loaders[`../locales/${base}/decisionLog.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, DECISION_LOG_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${DECISION_LOG_NS}" for "${base}"`, err);
  }
}

export function useDecisionLogT() {
  const { t, i18n: instance } = useTranslation(DECISION_LOG_NS, { useSuspense: false });
  useEffect(() => {
    void loadDecisionLogLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadDecisionLogLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
