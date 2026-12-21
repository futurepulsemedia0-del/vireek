/* `overview` i18n namespace (the /dashboard Overview page). English is bundled; other languages are lazy chunks and fall back to English. */
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import en from '@/locales/en/overview.json';

export const OVERVIEW_NS = 'overview';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/overview.json', '!../locales/en/overview.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', OVERVIEW_NS)) i18n.addResourceBundle('en', OVERVIEW_NS, en, true, true);

async function loadLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, OVERVIEW_NS)) return;
  const loader = loaders[`../locales/${base}/overview.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, OVERVIEW_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${OVERVIEW_NS}" for "${base}"`, err); // non-fatal: falls back to English
  }
}

export type OvT = (key: string, vars?: Record<string, string | number>) => string;

/** `t` with the assistant's name pre-bound as {{assistant}}. */
export function useOverviewT(assistantName?: string | null) {
  const { t, i18n: instance } = useTranslation(OVERVIEW_NS, { useSuspense: false });
  useEffect(() => {
    void loadLocale(instance, instance.language);
    const on = (lng: string) => { void loadLocale(instance, lng); };
    instance.on('languageChanged', on);
    return () => { instance.off('languageChanged', on); };
  }, [instance]);
  const lang = (instance.resolvedLanguage ?? instance.language ?? 'en').slice(0, 2);
  const assistant = assistantName?.trim() || (t('defaultAssistant') as string);
  const tt = useCallback<OvT>((key, vars) => t(key, { assistant, ...vars }) as string, [t, assistant]);
  return { t: tt, lang, rtl: ['fa', 'ar'].includes(lang), assistant };
}
