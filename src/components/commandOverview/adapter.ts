import { needsFollow, type CallRow, type DayStat } from '@/lib/overview/model';

export interface AdapterInput {
  rows: CallRow[]; days: DayStat[]; now: Date; biz: string; loading: boolean; failed: boolean; lineOk: boolean; canMoney: boolean;
  setup: { business: boolean; phone: boolean; tested: boolean };
}

/** Wall-clock time kept as UTC, because the design formats every date in UTC. */
const wall = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));
const same = (s: string) => ({ en: s, fa: s });
// Building a formatter is expensive, so build each one once instead of once per queue item.
const AGE: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
const ageEn = new Intl.DateTimeFormat('en-US', AGE);
const ageFa = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', AGE);
const tally = (l: CallRow[]) => ({ calls: l.length, jobs: l.filter((r) => r.outcome === 'booked').length, emerg: l.filter((r) => r.outcome === 'emergency').length });

export function toDesignData(i: AdapterInput) {
  const T = i.days.length - 1;
  const month = i.rows.filter((r) => r.day > T - 30);
  const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes();
  const out = (r: CallRow) => (r.outcome === 'booked' || r.status === 'booked' ? 'booked' : r.outcome === 'transferred' || r.outcome === 'spam' ? r.outcome : 'info');
  const open = i.rows.filter((r) => needsFollow(r)).sort((a, b) => Number(b.outcome === 'emergency') - Number(a.outcome === 'emergency') || b.at.getTime() - a.at.getTime());
  const waiting = new Set(open.map((r) => r.id));
  const call = (r: CallRow) => ({
    id: r.id, date: wall(r.at), who: r.name ?? '—', ph: r.phone ?? '', topic: same(r.topic || '—'), out: out(r), waiting: waiting.has(r.id),
    urgent: r.outcome === 'emergency', after: r.after, dur: r.durSec, val: i.canMoney && r.value ? r.value : null,
    note: r.summary ? same(r.summary) : { en: 'No summary for this call yet.', fa: 'هنوز خلاصه‌ای برای این تماس نیست.' },
  });
  // Newest 12, everything from today (the counters are computed from this list) and every open item.
  const shown = i.rows.filter((r, k) => k < 12 || r.day === T || waiting.has(r.id));
  const queue = open.map((r) => ({
    id: r.id, sev: 'needs', call: r.id, who: r.name ?? r.phone ?? '—', at: r.at.getTime(), urgent: r.outcome === 'emergency',
    what: r.topic || '—', title: same(`${r.name ?? r.phone ?? '—'}${r.topic ? ` · ${r.topic}` : ''}`), why: same(r.summary ?? r.topic ?? ''),
    age: { en: ageEn.format(r.at), fa: ageFa.format(r.at) },
    act: { en: 'Call back', fa: 'تماس بگیرید' },
  }));
  const d30 = i.days.slice(-30), d60 = i.days.slice(-60, -30);
  const answered = d30.map((d) => d.answered);
  const heat = new Array<number>(168).fill(0);
  month.forEach((r) => { heat[((r.at.getDay() + 6) % 7) * 24 + r.at.getHours()]++; });
  const hourly = new Array<number>(24).fill(0), hourlyAfter = new Array<number>(24).fill(0);
  i.rows.filter((r) => r.day === T - 1).forEach((r) => { hourly[r.at.getHours()]++; if (r.after) hourlyAfter[r.at.getHours()]++; });
  const n = (o: string) => month.filter((r) => out(r) === o).length;
  const date = (k: number) => wall(new Date(i.now.getFullYear(), i.now.getMonth(), i.now.getDate() - k, 12));
  const step = (id: string, done: boolean, en: string, fa: string, sub: [string, string], cta: [string, string, string]) =>
    ({ id, done, title: { en, fa }, sub: { en: sub[0], fa: sub[1] }, cta: { en: cta[0], fa: cta[1] }, href: cta[2] });
  const setup = [
    step('s1', true, 'Create your account', 'ساخت حساب', ['', ''], ['', '', '']),
    step('s2', i.setup.business, 'Add business details', 'افزودن مشخصات کسب‌وکار', ['Hours, service area, services', 'ساعت کاری، محدوده، خدمات'], ['Add details', 'افزودن مشخصات', '/dashboard/business-profile']),
    step('s3', i.setup.phone, 'Connect your phone number', 'اتصال شماره‌ی تلفن', ['Forward your business line, or get a new number.', 'خط کسب‌وکار را فوروارد کنید یا شماره‌ی تازه بگیرید.'], ['Connect number', 'اتصال شماره', '/dashboard/phone-numbers']),
    step('s4', i.setup.tested, 'Make a test call', 'یک تماس آزمایشی', ['Hear how your receptionist answers before customers do.', 'پیش از مشتریان پاسخ‌گویی را بشنوید.'], ['Make a test call', 'تماس آزمایشی', '/onboarding/first-call']),
  ];
  return {
    state: i.loading ? 'loading' : i.failed ? 'error' : i.rows.length ? 'active' : 'new',
    biz: i.biz, lineOk: i.lineOk, todayKey: date(0).toISOString().slice(0, 10),
    yest: tally(i.rows.filter((r) => r.day === T - 1 && minutes(r.at) <= minutes(i.now))),
    days: d30.map((_, k) => date(29 - k)), answered, prev: d30.map((_, k) => d60[k]?.answered ?? 0),
    total: month.length, prevTotal: d60.reduce((s, d) => s + d.total, 0), spike: answered.indexOf(Math.max(0, ...answered)),
    heat, afterHours: month.filter((r) => r.after).length, hourly, hourlyAfter,
    outcomes: { booked: n('booked'), info: n('info'), transferred: n('transferred'), spam: n('spam') },
    calls: shown.map(call), queue, setup, briefing: { look: [], clear: [] }, invoices: [], marketing: { rows: [] },
  };
}
