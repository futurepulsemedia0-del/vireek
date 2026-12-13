/* `textBack` i18n namespace: Missed-Call Text-Back settings card. */
/* English is bundled (fallback); other languages load on demand; a missing file => English. Same pattern as abuseNamespace.ts. */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enTextBack from '@/locales/en/textBack.json';

export const TEXT_BACK_NS = 'textBack';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/textBack.json', '!../locales/en/textBack.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', TEXT_BACK_NS)) {
  i18n.addResourceBundle('en', TEXT_BACK_NS, enTextBack, true, true);
}

async function loadTextBackLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, TEXT_BACK_NS)) return;
  const loader = loaders[`../locales/${base}/textBack.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, TEXT_BACK_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${TEXT_BACK_NS}" for "${base}"`, err);
  }
}

export function useTextBackT() {
  const { t, i18n: instance } = useTranslation(TEXT_BACK_NS, { useSuspense: false });
  useEffect(() => {
    void loadTextBackLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadTextBackLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
