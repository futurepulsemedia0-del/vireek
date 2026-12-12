/* `firstCall` i18n namespace. English is bundled (fallback); other languages load on demand. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enNs from '@/locales/en/firstCall.json';

export const FIRST_CALL_NS = 'firstCall';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/firstCall.json', '!../locales/en/firstCall.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', FIRST_CALL_NS)) {
  i18n.addResourceBundle('en', FIRST_CALL_NS, enNs, true, true);
}

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  const loader = loaders[`../locales/${base}/firstCall.json`];
  if (!loader || instance.hasResourceBundle(base, FIRST_CALL_NS)) return;
  try {
    instance.addResourceBundle(base, FIRST_CALL_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${FIRST_CALL_NS}" for "${base}"`, err);
  }
}

export function useFirstCallT() {
  const { t, i18n: instance } = useTranslation(FIRST_CALL_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
