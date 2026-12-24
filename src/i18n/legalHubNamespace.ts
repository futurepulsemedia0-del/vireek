/* `legalHub` namespace: legal center and MSA acceptance chrome only. The legal texts themselves are not translated. */
/* TODO(owner): the non-English strings are drafts; have a native reviewer check them before enabling the host.     */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/legalHub.json';

const NS = 'legalHub';
type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/legalHub.json', '!../locales/en/legalHub.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', NS)) i18n.addResourceBundle('en', NS, en, true, true);

export function useLegalHubT() {
  const { t, i18n: instance } = useTranslation(NS, { useSuspense: false });
  useEffect(() => {
    const load = async (lng: string) => {
      const base = (lng ?? '').slice(0, 2).toLowerCase();
      const loader = loaders[`../locales/${base}/legalHub.json`];
      if (!loader || instance.hasResourceBundle(base, NS)) return;
      try {
        instance.addResourceBundle(base, NS, await loader(), true, true);
        // Re-render with the freshly added bundle.
        if (instance.language === lng) await instance.changeLanguage(lng);
      } catch (err) {
        console.warn(`[i18n] Could not load "${NS}" for "${base}"`, err);
      }
    };
    void load(instance.language);
    instance.on('languageChanged', load);
    return () => { instance.off('languageChanged', load); };
  }, [instance]);
  return { t };
}
