/* `widgetStudio` namespace: English is bundled (fallback), other languages load on demand. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import en from '@/locales/widgetStudio/en.json';

const NS = 'widgetStudio';
type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/widgetStudio/*.json', '!../locales/widgetStudio/en.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', NS)) i18n.addResourceBundle('en', NS, en, true, true);

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, NS)) return;
  const loader = loaders[`../locales/widgetStudio/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${NS}" for "${base}"`, err);
  }
}

export function useStudioT() {
  const { t, i18n: instance } = useTranslation(NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => void loadLocale(instance, lng);
    instance.on('languageChanged', onChange);
    return () => instance.off('languageChanged', onChange);
  }, [instance]);
  return { t, lang: instance.language || 'en' };
}
