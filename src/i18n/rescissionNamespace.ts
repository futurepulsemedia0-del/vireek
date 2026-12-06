import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enRescission from '@/locales/rescission/en.json';

export const RESCISSION_NS = 'rescission';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/rescission/*.json', '!../locales/rescission/en.json'], {
  import: 'default',
}) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', RESCISSION_NS)) {
  i18n.addResourceBundle('en', RESCISSION_NS, enRescission, true, true);
}

async function loadRescissionLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, RESCISSION_NS)) return;
  const loader = loaders[`../locales/rescission/${base}.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, RESCISSION_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${RESCISSION_NS}" for "${base}"`, err);
  }
}

export function useRescissionT() {
  const { t, i18n: instance } = useTranslation(RESCISSION_NS, { useSuspense: false });
  useEffect(() => {
    void loadRescissionLocale(instance, instance.language);
    const onChange = (lng: string) => {
      void loadRescissionLocale(instance, lng);
    };
    instance.on('languageChanged', onChange);
    return () => {
      instance.off('languageChanged', onChange);
    };
  }, [instance]);
  return { t, i18n: instance };
}
