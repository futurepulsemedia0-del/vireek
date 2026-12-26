/* ------------------------------------------------------------------ */
/*  `hostmove` i18n namespace: the move from vireek.com to app.        */
/*  English is bundled (fallback); other languages load on demand.     */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enHostmove from '@/locales/hostmove/en.json';

export const HOSTMOVE_NS = 'hostmove';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/hostmove/*.json', '!../locales/hostmove/en.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', HOSTMOVE_NS)) i18n.addResourceBundle('en', HOSTMOVE_NS, enHostmove, true, true);

async function load(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, HOSTMOVE_NS)) return;
  const loader = loaders[`../locales/hostmove/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, HOSTMOVE_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${HOSTMOVE_NS}" for "${base}"`, err);
  }
}

export function useHostmoveT() {
  const { t, i18n: instance } = useTranslation(HOSTMOVE_NS, { useSuspense: false });
  useEffect(() => {
    void load(instance, instance.language);
    const onChange = (lng: string) => { void load(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t };
}
