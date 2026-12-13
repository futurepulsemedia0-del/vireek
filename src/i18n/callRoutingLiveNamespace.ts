/* `callRoutingLive` i18n namespace for the live-routing panel on /dashboard/call-routing.
   English is bundled (fallback); every other language is its own chunk, loaded on first use. */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallRoutingLive from '@/locales/en/callRoutingLive.json';

export const CALL_ROUTING_LIVE_NS = 'callRoutingLive';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callRoutingLive.json', '!../locales/en/callRoutingLive.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_ROUTING_LIVE_NS)) {
  i18n.addResourceBundle('en', CALL_ROUTING_LIVE_NS, enCallRoutingLive, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_ROUTING_LIVE_NS)) return;
  const loader = loaders[`../locales/${base}/callRoutingLive.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_ROUTING_LIVE_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${CALL_ROUTING_LIVE_NS}" for "${base}"`, err);
  }
}

export function useCallRoutingLiveT() {
  const { t, i18n: instance } = useTranslation(CALL_ROUTING_LIVE_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
