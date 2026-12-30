import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import en from '@/locales/en/aigov.json';

const NS = 'aigov';
const loaders = import.meta.glob(['../locales/*/aigov.json', '!../locales/en/aigov.json'], { import: 'default' }) as Record<string, () => Promise<Record<string, unknown>>>;

if (!i18n.hasResourceBundle('en', NS)) i18n.addResourceBundle('en', NS, en, true, true);

/** English is bundled; other locales load lazily and fall back to English. */
export function useAiGovNamespace(): void {
  const { i18n: instance } = useTranslation();
  useEffect(() => {
    const base = (instance.language ?? '').slice(0, 2).toLowerCase();
    const loader = loaders[`../locales/${base}/aigov.json`];
    if (!loader || instance.hasResourceBundle(base, NS)) return;
    loader().then((r) => instance.addResourceBundle(base, NS, r, true, true)).catch(() => undefined);
  }, [instance, instance.language]);
}
