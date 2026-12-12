/* ------------------------------------------------------------------ */
/*  `demo` i18n namespace for the public "Talk to Sarah" demo (typed   */
/*  chat + voice). English is bundled as the fallback; every other      */
/*  language is its own chunk, fetched the first time it is selected.   */
/* ------------------------------------------------------------------ */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enDemo from '@/locales/en/demo.json';

export const DEMO_NS = 'demo';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/demo.json', '!../locales/en/demo.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', DEMO_NS)) {
  i18n.addResourceBundle('en', DEMO_NS, enDemo, true, true);
}

async function loadDemoLocale(instance: I18n, lng: string | undefined): Promise<boolean> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, DEMO_NS)) return false;
  const loader = loaders[`../locales/${base}/demo.json`];
  if (!loader) return false;
  try {
    instance.addResourceBundle(base, DEMO_NS, await loader(), true, true);
    return true;
  } catch (err) {
    console.warn(`[i18n] Could not load "${DEMO_NS}" for "${base}"`, err);
    return false;
  }
}

export function useDemoT() {
  const { t, i18n: instance } = useTranslation(DEMO_NS, { useSuspense: false });
  const [, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = (lng: string | undefined) => {
      void loadDemoLocale(instance, lng).then((added) => { if (added && alive) setTick((n) => n + 1); });
    };
    run(instance.language);
    const onChange = (lng: string) => run(lng);
    instance.on('languageChanged', onChange);
    return () => { alive = false; instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
