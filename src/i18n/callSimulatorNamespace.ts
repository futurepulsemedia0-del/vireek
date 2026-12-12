/* ------------------------------------------------------------------ */
/*  `callSimulator` i18n namespace for the Call Scripts test caller.   */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a callSimulator.json simply falls back to English.        */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallSimulator from '@/locales/en/callSimulator.json';

export const CALL_SIMULATOR_NS = 'callSimulator';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callSimulator.json', '!../locales/en/callSimulator.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALL_SIMULATOR_NS)) {
  i18n.addResourceBundle('en', CALL_SIMULATOR_NS, enCallSimulator, true, true);
}

async function loadCallSimulatorLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALL_SIMULATOR_NS)) return;
  const loader = loaders[`../locales/${base}/callSimulator.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALL_SIMULATOR_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CALL_SIMULATOR_NS}" for "${base}"`, err);
  }
}

export function useCallSimulatorT() {
  const { t, i18n: instance } = useTranslation(CALL_SIMULATOR_NS, { useSuspense: false });
  useEffect(() => {
    void loadCallSimulatorLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCallSimulatorLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
