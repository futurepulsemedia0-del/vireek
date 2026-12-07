/* ------------------------------------------------------------------ */
/*  `customerReferences` i18n namespace for the staff reference page. */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a customerReferences.json simply falls back to English.   */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enReferences from '@/locales/en/customerReferences.json';

export const CUSTOMER_REFERENCES_NS = 'customerReferences';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/customerReferences.json', '!../locales/en/customerReferences.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CUSTOMER_REFERENCES_NS)) {
  i18n.addResourceBundle('en', CUSTOMER_REFERENCES_NS, enReferences, true, true);
}

async function loadReferencesLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CUSTOMER_REFERENCES_NS)) return;
  const loader = loaders[`../locales/${base}/customerReferences.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CUSTOMER_REFERENCES_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CUSTOMER_REFERENCES_NS}" for "${base}"`, err);
  }
}

export function useCustomerReferencesT() {
  const { t, i18n: instance } = useTranslation(CUSTOMER_REFERENCES_NS, { useSuspense: false });
  useEffect(() => {
    void loadReferencesLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadReferencesLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
