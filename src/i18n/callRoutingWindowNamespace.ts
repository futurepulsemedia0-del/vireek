/* `callRoutingWindow` i18n namespace: the "only at certain times" editor for after-hours rules.          */
/* English is bundled (fallback); other languages load on demand; a missing file => English.            */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enBundle from '@/locales/en/callRoutingWindow.json';

export const CALL_ROUTING_WINDOW_NS = 'callRoutingWindow';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callRoutingWindow.json', '!../locales/en/callRoutingWindow.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_ROUTING_WINDOW_NS)) {
  i18n.addResourceBundle('en', CALL_ROUTING_WINDOW_NS, enBundle, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_ROUTING_WINDOW_NS)) return;
  const loader = loaders[`../locales/${base}/callRoutingWindow.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_ROUTING_WINDOW_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${CALL_ROUTING_WINDOW_NS}" for "${base}"`, err);
  }
}

export function useCallRoutingWindowT() {
  const { t, i18n: instance } = useTranslation(CALL_ROUTING_WINDOW_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
