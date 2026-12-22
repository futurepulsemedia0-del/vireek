import { needsFollow, type CallRow, type DayStat } from '@/lib/overview/model';

export interface StyleInput {
  rows: CallRow[]; days: DayStat[]; now: Date; biz: string; phone: string; loading: boolean; failed: boolean; canMoney: boolean;
  done: { business: boolean; phone: boolean };
}
const both = (s: string) => ({ en: s, fa: s });
const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

export function toStyleData(i: StyleInput) {
  const T = i.days.length - 1, d30 = i.days.slice(-30), d60 = i.days.slice(-60, -30), month = i.rows.filter((r) => r.day > T - 30);
  const out = (r: CallRow) => (r.outcome === 'booked' || r.status === 'booked' ? 'booked' : r.outcome === 'transferred' || r.outcome === 'spam' ? r.outcome : 'info');
  const call = (r: CallRow) => ({
    id: r.id, h: r.at.getHours(), m: r.at.getMinutes(), caller: both(r.name ?? r.phone ?? '—'), topic: both(r.topic || '—'), outcome: out(r),
    emergency: r.outcome === 'emergency', dur: r.durSec, value: i.canMoney && r.value ? r.value : null, summary: both(r.summary ?? ''),
    transcript: r.transcript ? [['caller', r.transcript, r.transcript]] : [],
  });
  const open = i.rows.filter((r) => needsFollow(r));
  const spark = (f: (d: DayStat) => number) => i.days.slice(-14).map(f);
  const Td = i.days[T], Y = i.days[T - 1];
  const hours = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
  const cells = Array.from({ length: 7 }, () => new Array<number>(12).fill(0));
  month.forEach((r) => { cells[(r.at.getDay() + 6) % 7][Math.floor(r.at.getHours() / 2)]++; });
  const current = d30.map((d) => d.total), previous = d30.map((_, k) => d60[k]?.total ?? 0);
  const start = (back: number) => ymd(new Date(i.now.getFullYear(), i.now.getMonth(), i.now.getDate() - back));
  const missed = month.filter((r) => r.after && r.outcome === 'missed').length;
  const brief = (en: boolean) => [en ? `Today: ${Td.answered} calls answered, ${Td.out.booked} jobs booked.` : `امروز: ${Td.answered} تماس پاسخ داده شد و ${Td.out.booked} کار رزرو شد.`,
    en ? `${open.length} items are waiting for you.` : `${open.length} مورد منتظر شماست.`];
  return {
    state: i.loading ? 'loading' : i.failed ? 'error' : i.rows.length ? 'active' : 'new',
    biz: { name: i.biz, phone: i.phone }, now: { y: i.now.getFullYear(), mo: i.now.getMonth() + 1, d: i.now.getDate(), h: i.now.getHours(), m: i.now.getMinutes() },
    live: null,
    kpi: {
      answered: { value: Td.answered, delta: Td.answered - Y.answered, spark: spark((d) => d.answered) },
      booked: { value: Td.out.booked, spark: spark((d) => d.out.booked) },
      emergency: { value: Td.out.emergency, spark: spark((d) => d.out.emergency) },
      recovered: { value: i.days.slice(-7).reduce((s, d) => s + d.recovered, 0), spark: i.days.slice(-6).map((d) => d.recovered) },
    },
    answerRate: month.length ? month.filter((r) => r.outcome !== 'missed').length / month.length : 0,
    volume: { start: start(29), prevStart: start(59), current, previous, max: Math.ceil(Math.max(1, ...current, ...previous) / 10) * 10, note: { i: -1, en: '', fa: '' } },
    heat: { hours, cells, max: Math.max(1, ...cells.flat()) },
    outcomes: ['booked', 'info', 'spam', 'transferred'].map((k) => ({ k, v: month.filter((r) => out(r) === k).length })),
    after: { before: missed, after: missed, total: month.filter((r) => r.after).length },
    calls: [...i.rows.slice(0, 8), ...open.filter((r) => !i.rows.slice(0, 8).includes(r))].map(call),
    queue: open.map((r) => ({
      id: r.id, kind: r.outcome === 'emergency' ? 'emergency' : 'callback', call: r.id, min: Math.round((i.now.getTime() - r.at.getTime()) / 60000),
      title: both(r.topic || r.name || '—'), body: both(r.summary ?? r.name ?? r.phone ?? ''), action: { en: 'Mark done', fa: 'انجام شد' }, done: { en: 'Done', fa: 'انجام شد' },
    })),
    briefing: { en: brief(true), fa: brief(false) }, system: { integrations: [] },
    steps: [{ k: 's1', done: true }, { k: 's2', done: i.done.business }, { k: 's3', done: i.done.phone }, { k: 's4', done: i.rows.length > 0 }],
  };
}
