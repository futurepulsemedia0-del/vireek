/* `callsEmergency` i18n namespace: emergency badge, filter, column and escalation line on the Calls page. */
/* English is bundled (fallback); other languages load on demand; a missing file => English.            */

import { createElement, Fragment, useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n } from 'i18next';
import i18n from '@/i18n';
import enCallsEmergency from '@/locales/en/callsEmergency.json';

export const CALLS_EMERGENCY_NS = 'callsEmergency';

type Loader = () => Promise<Record<string, unknown>>;
const loaders = import.meta.glob(['../locales/*/callsEmergency.json', '!../locales/en/callsEmergency.json'], { import: 'default' }) as Record<string, Loader>;

if (!i18n.hasResourceBundle('en', CALLS_EMERGENCY_NS)) {
  i18n.addResourceBundle('en', CALLS_EMERGENCY_NS, enCallsEmergency, true, true);
}

async function loadCallsEmergencyLocale(instance: I18n, lng: string | undefined): Promise<void> {
  const base = (lng ?? '').slice(0, 2).toLowerCase();
  if (!base || base === 'en' || instance.hasResourceBundle(base, CALLS_EMERGENCY_NS)) return;
  const loader = loaders[`../locales/${base}/callsEmergency.json`];
  if (!loader) return;
  try {
    instance.addResourceBundle(base, CALLS_EMERGENCY_NS, await loader(), true, true);
  } catch (err) {
    console.warn(`[i18n] Could not load "${CALLS_EMERGENCY_NS}" for "${base}"`, err);
  }
}

export function useCallsEmergencyT() {
  const { t, i18n: instance } = useTranslation(CALLS_EMERGENCY_NS, { useSuspense: false });
  useEffect(() => {
    void loadCallsEmergencyLocale(instance, instance.language);
    const onChange = (lng: string) => { void loadCallsEmergencyLocale(instance, lng); };
    instance.on('languageChanged', onChange);
    return () => { instance.off('languageChanged', onChange); };
  }, [instance]);
  return { t, language: instance.language || 'en' };
}

/** Non-hook lookup for plain functions that run during render (re-evaluated whenever the caller re-renders). */
export function tCallsEmergency(key: string, options?: Record<string, unknown>): string {
  return String(i18n.t(key, { ns: CALLS_EMERGENCY_NS, ...options }));
}

export type CallsEmergencyTextKey = 'detailBadge' | 'filterOnly' | 'column' | 'pill';

/** Inline text that subscribes to language changes itself, so it can be dropped into any JSX without touching the parent. */
export function EmergencyText({ k }: { k: CallsEmergencyTextKey }): ReactElement {
  const { t } = useCallsEmergencyT();
  return createElement(Fragment, null, t(k));
}
