/* ------------------------------------------------------------------ */
/*  `maWorkspace` i18n namespace for /dashboard/ma-workspace.          */
/*  English is bundled (fallback); other languages      */
/*  load on demand from src/locales/maWorkspace/<lng>.json when present.  */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enMa from '@/locales/maWorkspace/en.json';

export const MA_NS = 'maWorkspace';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/maWorkspace/*.json', '!../locales/maWorkspace/en.json'], {
  import: 'default',
}) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', MA_NS)) {
  i18n.addResourceBundle('en', MA_NS, enMa, true, true);
}

async function loadMaLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, MA_NS)) return;
  const loader = loaders[`../locales/maWorkspace/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, MA_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${MA_NS}" for "${base}"`, err);
  }
}

export function useMaT() {
  const { t, i18n: instance } = useTranslation(MA_NS, { useSuspense: false });
  useEffect(() => {
    void loadMaLocale(instance, instance.language);
    const onChange = (lng: string) => {
      void loadMaLocale(instance, lng);
    };
    instance.on('languageChanged', onChange);
    return () => {
      instance.off('languageChanged', onChange);
    };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
