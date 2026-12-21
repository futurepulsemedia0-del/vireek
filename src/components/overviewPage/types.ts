import type { OvT } from '@/i18n/overviewNamespace';
import type { OvFmt } from '@/lib/overview/fmt';
import { dayDate, type Outcome, type CallRow } from '@/lib/overview/model';

export interface Ctx { t: OvT; fmt: OvFmt; lang: string; rtl: boolean; now: Date; locale: string; canMoney: boolean }
export const dayLabel = (c: Ctx, i: number) => c.fmt.dfmt(dayDate(i, c.now), { month: 'short', day: 'numeric' });
export const outLabel = (c: Ctx, o: Outcome) => c.t('o_' + o);
export const callName = (c: Ctx, r: Pick<CallRow, 'name' | 'phone'>) => r.name || r.phone || c.t('unknown');
/** "5 min ago" for recent calls, "Yesterday, 17:40" / "Dec 12, 09:20" for older ones. */
export function relTime(c: Ctx, r: CallRow): string {
  const diff = Math.round((c.now.getTime() - r.at.getTime()) / 60000);
  if (diff < 1) return c.fmt.rtf.format(0, 'minute');
  if (diff < 60) return c.fmt.rtf.format(-diff, 'minute');
  if (diff < 720) return c.fmt.rtf.format(-Math.floor(diff / 60), 'hour');
  const when = r.day === 58 ? c.t('yesterday') : c.fmt.dfmt(r.at, { month: 'short', day: 'numeric' });
  return `${when}, ${c.fmt.time(r.at)}`;
}
export const exactTime = (c: Ctx, r: CallRow) => c.fmt.dfmt(r.at, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
