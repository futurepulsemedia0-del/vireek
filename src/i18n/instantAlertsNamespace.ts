/* `instantAlerts` i18n namespace. English is bundled (fallback); other languages load on demand
   (same mechanism as revenueRealizationNamespace.ts). A language without an instantAlerts.json falls back to English. */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enNs from '@/locales/en/instantAlerts.json';

export const IA_NS = 'instantAlerts';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/instantAlerts.json', '!../locales/en/instantAlerts.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', IA_NS)) i18n.addResourceBundle('en', IA_NS, enNs, true, true);

async function load(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, IA_NS)) return;
  const loader = loaders[`../locales/${base}/instantAlerts.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, IA_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${IA_NS}" for "${base}"`, err); // non-fatal: English fallback
  }
}

export function useInstantAlertsT() {
  const { t, i18n: instance } = useTranslation(IA_NS, { useSuspense: false });
  useEffect(() => {
    void load(instance, instance.language);
    const onChange = (lng: string) => { void load(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
