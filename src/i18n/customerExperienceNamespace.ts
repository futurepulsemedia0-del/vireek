/* `customerExperience` i18n namespace: English bundled, other languages lazy. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/customerExperience.json';

const NS = 'customerExperience';
const loaders = import.meta.glob(['../locales/*/customerExperience.json', '!../locales/en/customerExperience.json'], { import: 'default' }) as Record<string, () => Promise<Record<string, unknown>>>;

if (!i18n.hasResourceBundle('en', NS)) i18n.addResourceBundle('en', NS, en, true, true);

export function useCxT() {
  const { t, i18n: instance } = useTranslation(NS, { useSuspense: false });
  const lang = instance.language?.slice(0, 2) || 'en';
  useEffect(() => {
    const load = loaders[`../locales/${lang}/customerExperience.json`];
    if (!load || instance.hasResourceBundle(lang, NS)) return;
    load()
      .then((res) => {
        instance.addResourceBundle(lang, NS, res, true, true);
        void instance.changeLanguage(instance.language);
      })
      .catch((e) => console.warn(`[i18n] Could not load ${NS} for ${lang}`, e));
  }, [instance, lang]);
  return { t, lang };
}
