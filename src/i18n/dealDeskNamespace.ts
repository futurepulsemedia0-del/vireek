/* `dealDesk` i18n namespace: English bundled, other languages load on demand. */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enDeals from '@/locales/dealDesk/en.json';

export const DEALS_NS = 'dealDesk';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/dealDesk/*.json', '!../locales/dealDesk/en.json'], {
  import: 'default',
}) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', DEALS_NS)) {
  i18n.addResourceBundle('en', DEALS_NS, enDeals, true, true);
}

async function loadDealsLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, DEALS_NS)) return;
  const loader = loaders[`../locales/dealDesk/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, DEALS_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${DEALS_NS}" for "${base}"`, err);
  }
}

export function useDealsT() {
  const { t, i18n: instance } = useTranslation(DEALS_NS, { useSuspense: false });
  useEffect(() => {
    void loadDealsLocale(instance, instance.language);
    const onChange = (lng: string) => {
      void loadDealsLocale(instance, lng);
    };
    instance.on('languageChanged', onChange);
    return () => {
      instance.off('languageChanged', onChange);
    };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
