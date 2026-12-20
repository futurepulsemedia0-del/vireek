/* `humanTransfer` i18n namespace. English is bundled (it is the fallback); every other language is its own
   chunk (src/locales/<lng>/humanTransfer.json), fetched the first time it is selected. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enHumanTransfer from '@/locales/en/humanTransfer.json';

export const HUMAN_TRANSFER_NS = 'humanTransfer';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/humanTransfer.json', '!../locales/en/humanTransfer.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', HUMAN_TRANSFER_NS)) i18n.addResourceBundle('en', HUMAN_TRANSFER_NS, enHumanTransfer, true, true);

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, HUMAN_TRANSFER_NS)) return;
  const loader = loaders[`../locales/${base}/humanTransfer.json`];
  if (!loader) return;
  try { instance.addResourceBundle(base, HUMAN_TRANSFER_NS, await loader(), true, true); }
  catch (err) { console.warn(`[i18n] Could not load "${HUMAN_TRANSFER_NS}" for "${base}"`, err); }
}

export function useHumanTransferT() {
  const { t, i18n: instance } = useTranslation(HUMAN_TRANSFER_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
