/* `liveOps` i18n namespace. English is bundled (it is the fallback); every other language is its own
   chunk (src/locales/<lng>/liveOps.json), fetched the first time it is selected. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enLiveOps from '@/locales/en/liveOps.json';

export const LIVE_OPS_NS = 'liveOps';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/liveOps.json', '!../locales/en/liveOps.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', LIVE_OPS_NS)) i18n.addResourceBundle('en', LIVE_OPS_NS, enLiveOps, true, true);

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, LIVE_OPS_NS)) return;
  const loader = loaders[`../locales/${base}/liveOps.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, LIVE_OPS_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${LIVE_OPS_NS}" for "${base}"`, err);
  }
}

export function useLiveOpsT() {
  const { t, i18n: instance } = useTranslation(LIVE_OPS_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => void loadLocale(instance, lng);
    instance.on('languageChanged', onChange);
    return () => instance.off('languageChanged', onChange);
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
