/* ------------------------------------------------------------------ */
/*  `coi` i18n namespace: /staff/coi (staff conflict-of-interest).     */
/*  English is bundled; other languages are lazy chunks and fall back  */
/*  to English when missing.                                           */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCoi from '@/locales/en/coi.json';

export const COI_NS = 'coi';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/coi.json', '!../locales/en/coi.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', COI_NS)) {
  i18n.addResourceBundle('en', COI_NS, enCoi, true, true);
}

async function loadCoiLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, COI_NS)) return;
  const loader = loaders[`../locales/${base}/coi.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, COI_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${COI_NS}" for "${base}"`, err);
  }
}

export function useCoiT() {
  const { t, i18n: instance } = useTranslation(COI_NS, { useSuspense: false });
  useEffect(() => {
    void loadCoiLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCoiLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
