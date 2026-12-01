/* ------------------------------------------------------------------ */
/*  `sidecar` i18n namespace (Sidecar Mode). English is bundled as the  */
/*  fallback; Persian (and any other language) loads on demand from     */
/*  src/locales/sidecar/<lng>.json.                                     */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enSidecar from '@/locales/sidecar/en.json';

export const SIDECAR_NS = 'sidecar';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/sidecar/*.json', '!../locales/sidecar/en.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', SIDECAR_NS)) {
  i18n.addResourceBundle('en', SIDECAR_NS, enSidecar, true, true);
}

async function loadSidecarLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, SIDECAR_NS)) return;
  const loader = loaders[`../locales/sidecar/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, SIDECAR_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${SIDECAR_NS}" for "${base}"`, err);
  }
}

export function useSidecarT() {
  const { t, i18n: instance } = useTranslation(SIDECAR_NS, { useSuspense: false });
  useEffect(() => {
    void loadSidecarLocale(instance, instance.language);
    const onChange = (lng: string) => {
      void loadSidecarLocale(instance, lng);
    };
    instance.on('languageChanged', onChange);
    return () => {
      instance.off('languageChanged', onChange);
    };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
