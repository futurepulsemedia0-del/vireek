/* `phoneFlagship` i18n namespace: the Phone & routing screens. */
/* English is bundled (fallback); other languages load on demand; a missing file => English. */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enBundle from '@/locales/en/phoneFlagship.json';

export const PHONE_FLAGSHIP_NS = 'phoneFlagship';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/phoneFlagship.json', '!../locales/en/phoneFlagship.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', PHONE_FLAGSHIP_NS)) {
  i18n.addResourceBundle('en', PHONE_FLAGSHIP_NS, enBundle, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, PHONE_FLAGSHIP_NS)) return;
  const loader = loaders[`../locales/${base}/phoneFlagship.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, PHONE_FLAGSHIP_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${PHONE_FLAGSHIP_NS}" for "${base}"`, err);
  }
}

export function usePhoneFlagshipT() {
  const { t, i18n: instance } = useTranslation(PHONE_FLAGSHIP_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
