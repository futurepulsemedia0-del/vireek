/* `desk` i18n namespace. English is bundled (fallback); Persian is a lazy chunk; other languages fall back to English. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/desk.json';

export const DESK_NS = 'desk';

if (!i18n.hasResourceBundle('en', DESK_NS)) i18n.addResourceBundle('en', DESK_NS, en, true, true);

export function useDeskT() {
  const { t, i18n: instance } = useTranslation(DESK_NS, { useSuspense: false });
  const lang = (instance.language ?? 'en').slice(0, 2);
  useEffect(() => {
    if (lang !== 'fa' || instance.hasResourceBundle('fa', DESK_NS)) return;
    void import('@/locales/fa/desk.json').then((m) => instance.addResourceBundle('fa', DESK_NS, m.default, true, true));
  }, [instance, lang]);
  return t as unknown as (key: string, opts?: Record<string, unknown>) => string;
}
