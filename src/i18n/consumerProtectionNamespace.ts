import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/consumerProtection/en.json';

export const CONSUMER_PROTECTION_NS = 'consumerProtection';

const loaders = import.meta.glob(['../locales/consumerProtection/*.json', '!../locales/consumerProtection/en.json'], {
  import: 'default',
}) as Record<string, () => Promise<Record<string, unknown>>>;

if (!i18n.hasResourceBundle('en', CONSUMER_PROTECTION_NS)) {
  i18n.addResourceBundle('en', CONSUMER_PROTECTION_NS, en, true, true);
}

export function useConsumerProtectionT() {
  const { t, i18n: instance } = useTranslation(CONSUMER_PROTECTION_NS, { useSuspense: false });
  useEffect(() => {
    const load = async (lng: string | undefined) => {
      const base = (lng ?? '').slice(0, 2).toLowerCase();
      const loader = loaders[`../locales/consumerProtection/${base}.json`];
      if (!loader || instance.hasResourceBundle(base, CONSUMER_PROTECTION_NS)) return;
      try {
        instance.addResourceBundle(base, CONSUMER_PROTECTION_NS, await loader(), true, true);
      } catch (err) {
        console.warn(`[i18n] Could not load "${CONSUMER_PROTECTION_NS}" for "${base}"`, err);
      }
    };
    void load(instance.language);
    instance.on('languageChanged', load);
    return () => instance.off('languageChanged', load);
  }, [instance]);
  return { t, i18n: instance };
}
