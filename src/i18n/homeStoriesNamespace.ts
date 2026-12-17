/* ------------------------------------------------------------------ */
/*  `homeStories` i18n namespace: the three story sections on the      */
/*  homepage (EmergencyPanels, JobAnatomy, CallsInTheDark).            */
/*  English is bundled (fallback); every other language is its own     */
/*  chunk, fetched the first time it is selected. Same pattern as      */
/*  textBackNamespace.ts. A missing file falls back to English.        */
/* ------------------------------------------------------------------ */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enStories from '@/locales/en/homeStories.json';

export const HOME_STORIES_NS = 'homeStories';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/homeStories.json', '!../locales/en/homeStories.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', HOME_STORIES_NS)) {
  i18n.addResourceBundle('en', HOME_STORIES_NS, enStories, true, true);
}

async function loadStoriesLocale(instance: I18n, lng: string | undefined): Promise<boolean> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, HOME_STORIES_NS)) return false;
  const loader = loaders[`../locales/${base}/homeStories.json`];
  if (!loader) return false;
  try {
    instance.addResourceBundle(base, HOME_STORIES_NS, await loader(), true, true);
    return true;
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${HOME_STORIES_NS}" for "${base}"`, err);
    return false;
  }
}

export function useStoriesT() {
  const { t, i18n: instance } = useTranslation(HOME_STORIES_NS, { useSuspense: false });
  const [, setLoadedTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = (lng: string | undefined): void => {
      void loadStoriesLocale(instance, lng).then((added) => {
        if (added && alive) setLoadedTick((n) => n + 1);
      });
    };
    run(instance.language);
    const onChange = (lng: string): void => run(lng);
    instance.on('languageChanged', onChange);
    return () => {
      alive = false;
      instance.off('languageChanged', onChange);
    };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
