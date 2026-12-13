/* `warmTransfer` i18n namespace: call-transfer log on the On-Call page and the Escalation settings card.  */
/* English is bundled (fallback); other languages load on demand; a missing file => English.              */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enWarmTransfer from '@/locales/en/warmTransfer.json';

export const WARM_TRANSFER_NS = 'warmTransfer';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/warmTransfer.json', '!../locales/en/warmTransfer.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', WARM_TRANSFER_NS)) {
  i18n.addResourceBundle('en', WARM_TRANSFER_NS, enWarmTransfer, true, true);
}

async function loadWarmTransferLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, WARM_TRANSFER_NS)) return;
  const loader = loaders[`../locales/${base}/warmTransfer.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, WARM_TRANSFER_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${WARM_TRANSFER_NS}" for "${base}"`, err);
  }
}

export function useWarmTransferT() {
  const { t, i18n: instance } = useTranslation(WARM_TRANSFER_NS, { useSuspense: false });
  useEffect(() => {
    void loadWarmTransferLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadWarmTransferLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
