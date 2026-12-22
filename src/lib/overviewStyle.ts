import { useSyncExternalStore } from 'react';

export const OVERVIEW_STYLES = [
  { id: 'command', label: 'Command Center' },
  { id: 'conversation', label: 'Conversation First' },
  { id: 'ledger', label: 'Editorial Ledger' },
  { id: 'mission', label: 'Mission Control' },
  { id: 'soft', label: 'Soft Health' },
] as const;
export type OverviewStyleId = (typeof OVERVIEW_STYLES)[number]['id'];

const KEY = 'vireek.overviewStyle';
const EVT = 'vireek:overview-style';

export function getOverviewStyle(): OverviewStyleId {
  try {
    const v = localStorage.getItem(KEY);
    return OVERVIEW_STYLES.some((s) => s.id === v) ? (v as OverviewStyleId) : 'command';
  } catch { return 'command'; }
}
export function setOverviewStyle(id: OverviewStyleId) {
  try { localStorage.setItem(KEY, id); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVT));
}
export function useOverviewStyle(): OverviewStyleId {
  return useSyncExternalStore(
    (cb) => { window.addEventListener(EVT, cb); window.addEventListener('storage', cb); return () => { window.removeEventListener(EVT, cb); window.removeEventListener('storage', cb); }; },
    getOverviewStyle, () => 'command',
  );
}
