/* `callSummaryEmail` i18n namespace: Settings card for the per-call summary email.            */
/* English is bundled (fallback); other languages load on demand; a missing file => English. */
/* Same pattern as abuseNamespace.ts.                                                         */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallSummaryEmail from '@/locales/en/callSummaryEmail.json';

export const CALL_SUMMARY_EMAIL_NS = 'callSummaryEmail';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callSummaryEmail.json', '!../locales/en/callSummaryEmail.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_SUMMARY_EMAIL_NS)) {
  i18n.addResourceBundle('en', CALL_SUMMARY_EMAIL_NS, enCallSummaryEmail, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_SUMMARY_EMAIL_NS)) return;
  const loader = loaders[`../locales/${base}/callSummaryEmail.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_SUMMARY_EMAIL_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${CALL_SUMMARY_EMAIL_NS}" for "${base}"`, err);
  }
}

export function useCallSummaryEmailT() {
  const { t, i18n: instance } = useTranslation(CALL_SUMMARY_EMAIL_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
