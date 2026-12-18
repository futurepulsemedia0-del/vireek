/* ------------------------------------------------------------------ */
/*  `accountMenu` i18n namespace for the dashboard account menu.      */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without an accountMenu.json simply falls back to English.         */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enAccountMenu from '@/locales/en/accountMenu.json';

export const ACCOUNT_MENU_NS = 'accountMenu';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/accountMenu.json', '!../locales/en/accountMenu.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', ACCOUNT_MENU_NS)) {
  i18n.addResourceBundle('en', ACCOUNT_MENU_NS, enAccountMenu, true, true);
}

async function loadAccountMenuLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, ACCOUNT_MENU_NS)) return;
  const loader = loaders[`../locales/${base}/accountMenu.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, ACCOUNT_MENU_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${ACCOUNT_MENU_NS}" for "${base}"`, err);
  }
}

export function useAccountMenuT() {
  const { t, i18n: instance } = useTranslation(ACCOUNT_MENU_NS, { useSuspense: false });
  useEffect(() => {
    void loadAccountMenuLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadAccountMenuLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
