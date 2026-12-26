/* `payPages` i18n namespace: the customer payment pages. English is bundled (fallback); the other eight        */
/* languages load on demand and fall back to English.                                                          */
/* [COUNSEL] renewConsent authorises a recurring charge. The non-English wording is a machine-assisted draft    */
/* and needs native legal review before auto-renew is offered to customers in those languages.                  */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import en from '@/locales/en/payPages.json';

export const PAY_PAGES_NS = 'payPages';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/payPages.json', '!../locales/en/payPages.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', PAY_PAGES_NS)) {
  i18n.addResourceBundle('en', PAY_PAGES_NS, en, true, true);
}

/** True only when a bundle was added by this call, which is the one case that needs a re-render. */
async function loadLocale(instance: I18n, lng: string | undefined): Promise<boolean> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, PAY_PAGES_NS)) return false;
  const loader = loaders[`../locales/${base}/payPages.json`];
  if (!loader) return false;
  try {
    instance.addResourceBundle(base, PAY_PAGES_NS, await loader(), true, true);
    return true;
  } catch (err) {
    console.warn(`[i18n] Could not load "${PAY_PAGES_NS}" for "${base}"`, err);
    return false;
  }
}

export function usePayT() {
  const { t, i18n: instance } = useTranslation(PAY_PAGES_NS, { useSuspense: false });
  const [, setLoaded] = useState(0);
  useEffect(() => {
    // A bundle added after the language changed does not re-render by itself.
    const load = (lng: string | undefined) => { void loadLocale(instance, lng).then((added) => { if (added) setLoaded((n) => n + 1); }); };
    load(instance.language);
    const onChange = (lng: string) => { load(lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
