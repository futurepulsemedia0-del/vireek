/* `dataGovernance` namespace: English is bundled, other languages load lazily and fall back to English. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/dataGovernance.json';

export const DATA_GOVERNANCE_NS = 'dataGovernance';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/dataGovernance.json', '!../locales/en/dataGovernance.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', DATA_GOVERNANCE_NS)) {
  i18n.addResourceBundle('en', DATA_GOVERNANCE_NS, en, true, true);
}

export function useDataGovernanceT() {
  const { t, i18n: instance } = useTranslation(DATA_GOVERNANCE_NS, { useSuspense: false });
  const lang = (instance.language || 'en').slice(0, 2).toLowerCase();
  useEffect(() => {
    const loader = loaders[`../locales/${lang}/dataGovernance.json`];
    if (!loader || instance.hasResourceBundle(lang, DATA_GOVERNANCE_NS)) return;
    loader()
      .then((bundle) => instance.addResourceBundle(lang, DATA_GOVERNANCE_NS, bundle, true, true))
      .catch((err) => console.warn('[i18n] dataGovernance bundle failed', err));
  }, [instance, lang]);
  return t;
}
