/* `franchiseNetwork` i18n namespace. English is bundled; Persian loads on demand; missing => English. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/franchiseNetwork.json';

export const FRANCHISE_NETWORK_NS = 'franchiseNetwork';
const loaders = import.meta.glob(['../locales/*/franchiseNetwork.json', '!../locales/en/franchiseNetwork.json'], { import: 'default' }) as Record<string, () => Promise<Record<string, unknown>>>;

if (!i18n.hasResourceBundle('en', FRANCHISE_NETWORK_NS)) i18n.addResourceBundle('en', FRANCHISE_NETWORK_NS, en, true, true);

export function useFranchiseNetworkT() {
  const { t, i18n: instance } = useTranslation(FRANCHISE_NETWORK_NS, { useSuspense: false });
  useEffect(() => {
    const load = async (lng: string) => {
      const base = lng.slice(0, 2).toLowerCase();
      const loader = loaders[`../locales/${base}/franchiseNetwork.json`];
      if (!loader || instance.hasResourceBundle(base, FRANCHISE_NETWORK_NS)) return;
      try { instance.addResourceBundle(base, FRANCHISE_NETWORK_NS, await loader(), true, true); }
      catch (err) { console.warn('[i18n] franchiseNetwork', err); }
    };
    const onChange = (lng: string) => { void load(lng); };
    onChange(instance.language || 'en');
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
