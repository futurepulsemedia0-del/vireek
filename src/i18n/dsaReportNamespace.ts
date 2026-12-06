/* `dsaReport` i18n namespace. English is bundled; other languages are lazy chunks (src/locales/<lng>/dsaReport.json) and fall back to English. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import en from '@/locales/en/dsaReport.json';

export const DSA_REPORT_NS = 'dsaReport';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/dsaReport.json', '!../locales/en/dsaReport.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', DSA_REPORT_NS)) {
  i18n.addResourceBundle('en', DSA_REPORT_NS, en, true, true);
}

async function loadDsaReportLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, DSA_REPORT_NS)) return;
  const loader = loaders[`../locales/${base}/dsaReport.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, DSA_REPORT_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${DSA_REPORT_NS}" for "${base}"`, err); // non-fatal: falls back to English
  }
}

export function useDsaReportT() {
  const { t, i18n: instance } = useTranslation(DSA_REPORT_NS, { useSuspense: false });
  useEffect(() => {
    void loadDsaReportLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadDsaReportLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
