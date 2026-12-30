/* `payerPipeline` i18n namespace: /dashboard/payer-claims. English bundled, others lazy. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/payerPipeline.json';

export const PAYER_PIPELINE_NS = 'payerPipeline';

const loaders = import.meta.glob(['../locales/*/payerPipeline.json', '!../locales/en/payerPipeline.json'], { import: 'default' }) as Record<
  string,
  () => Promise<Record<string, unknown>>
>;

if (!i18n.hasResourceBundle('en', PAYER_PIPELINE_NS)) i18n.addResourceBundle('en', PAYER_PIPELINE_NS, en, true, true);

export function usePayerT() {
  const api = useTranslation(PAYER_PIPELINE_NS);
  const lng = api.i18n.resolvedLanguage ?? api.i18n.language;
  useEffect(() => {
    const base = (lng ?? '').slice(0, 2).toLowerCase();
    const loader = loaders[`../locales/${base}/payerPipeline.json`];
    if (!loader || api.i18n.hasResourceBundle(base, PAYER_PIPELINE_NS)) return;
    void loader()
      .then((bundle) => {
        api.i18n.addResourceBundle(base, PAYER_PIPELINE_NS, bundle, true, true);
        return api.i18n.changeLanguage(api.i18n.language); // re-render with the new strings
      })
      .catch(() => undefined); // English fallback
  }, [lng, api.i18n]);

  const locale = lng || 'en';
  return {
    t: api.t,
    lang: locale,
    money: (cents: number | null) => (cents === null ? '—' : new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(cents / 100)),
    num: (n: number) => new Intl.NumberFormat(locale).format(n),
    date: (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)),
  };
}
