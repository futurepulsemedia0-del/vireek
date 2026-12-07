/* ------------------------------------------------------------------ */
/*  `corporateDataRoom` i18n namespace for the staff corporate data-room page.    */
/*  English is bundled (it is the fallback); every other language is   */
/*  its own chunk, fetched the first time it is selected. A language   */
/*  without a corporateDataRoom.json simply falls back to English.             */
/* ------------------------------------------------------------------ */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCorporateDataRoom from '@/locales/en/corporateDataRoom.json';

export const CORPORATE_DATA_ROOM_NS = 'corporateDataRoom';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/corporateDataRoom.json', '!../locales/en/corporateDataRoom.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CORPORATE_DATA_ROOM_NS)) {
  i18n.addResourceBundle('en', CORPORATE_DATA_ROOM_NS, enCorporateDataRoom, true, true);
}

async function loadCorporateDataRoomLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CORPORATE_DATA_ROOM_NS)) return;
  const loader = loaders[`../locales/${base}/corporateDataRoom.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CORPORATE_DATA_ROOM_NS, await loader(), true, true);
  } catch (err) {
    // Non-fatal: the UI falls back to English.
    console.warn(`[i18n] Could not load "${CORPORATE_DATA_ROOM_NS}" for "${base}"`, err);
  }
}

export function useCorporateDataRoomT() {
  const { t, i18n: instance } = useTranslation(CORPORATE_DATA_ROOM_NS, { useSuspense: false });
  useEffect(() => {
    void loadCorporateDataRoomLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCorporateDataRoomLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}
