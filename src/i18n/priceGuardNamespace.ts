/* ------------------------------------------------------------------ */
/*  `priceGuard` i18n namespace: the live price guard card.            */
/*  English is bundled; other languages are lazy chunks and fall back  */
/*  to English when missing.                                           */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enPriceGuard from '@/locales/en/priceGuard.json';

export const PRICE_GUARD_NS = 'priceGuard';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/priceGuard.json', '!../locales/en/priceGuard.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', PRICE_GUARD_NS)) {
  i18n.addResourceBundle('en', PRICE_GUARD_NS, enPriceGuard, true, true);
}

async function loadPriceGuardLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, PRICE_GUARD_NS)) return;
  const loader = loaders[`../locales/${base}/priceGuard.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, PRICE_GUARD_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${PRICE_GUARD_NS}" for "${base}"`, err);
  }
}

export function usePriceGuardT() {
  const { t, i18n: instance } = useTranslation(PRICE_GUARD_NS, { useSuspense: false });
  useEffect(() => {
    void loadPriceGuardLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadPriceGuardLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => instance.off('languageChanged', onChange);
  }, [instance]);
  return { t, language: instance.language };
}
