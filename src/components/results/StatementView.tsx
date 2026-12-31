import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShareLink } from '@/components/results/ShareLink';
import { Check, Copy, Share2, X } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  evidencePath, formatHours, formatMoney, formatMultiple, featureLabel, monthLabel,
  type Scoreboard, type ValueEvent,
} from '@/lib/valueScoreboard';
import { costLine } from '../../../supabase/functions/_shared/value-scoreboard/render';

const RECORD_LIMIT = 8;
const STAGES = ['Call', 'Booking', 'Job', 'Invoice', 'Payment'] as const;

/** Only stages the record itself proves: a measured money item is paid; the reference names its source. */
function provenStages(e: ValueEvent): Set<string> {
  const proven = new Set<string>(['Invoice', 'Payment']);
  const table = e.evidence_ref.split(':')[0];
  if (table === 'calls') proven.add('Call');
  if (table === 'jobs') proven.add('Job');
  return proven;
}

function Tag({ kind }: { kind: 'measured' | 'estimated' }) {
  const fa = useTranslation().i18n.language.startsWith('fa');
  const measured = kind === 'measured';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${measured ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'}`}>
      <span aria-hidden className={`h-2 w-2 bg-current ${measured ? 'rounded-full' : 'rounded-sm'}`} />
      {measured ? (fa ? 'اندازه‌گیری‌شده' : 'Measured') : (fa ? 'تخمینی' : 'Estimated')}
    </span>
  );
}

interface Props {
  board: Scoreboard;
  company: string;
  timezone: string;
  syncedAt: Date;
  canShare: boolean;
  onOpenEvent: (event: ValueEvent) => void;
}

export function StatementView({ board: b, company, timezone, syncedAt, canShare, onOpenEvent }: Props) {
  const fa = useTranslation().i18n.language.startsWith('fa');
  const tr = (en: string, f: string) => (fa ? f : en);
  const [why, setWhy] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const whyTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => { setWhy(null); setRecordId(null); setSharing(false); }, [b.window.month]);
  useEffect(() => { if (why) whyTitle.current?.focus(); }, [why]);
  useEffect(() => { setCopy('idle'); }, [b]);

  const money = (cents: number) => formatMoney(cents, b.currency);
  const lines = b.byFeature.filter((l) => l.measuredCents > 0);
  const paid = b.events.filter((e) => e.confidence === 'measured' && e.unit !== 'minutes' && e.currency === b.currency);
  const records = paid.filter((e) => e.source_feature === why);
  const record = records.find((e) => e.id === recordId) ?? records[0];
  const wins = [...paid].sort((x, y) => y.amount - x.amount).slice(0, 3);
  const cost = b.cost.reason === null ? b.cost.subscriptionCents : null;
  const net = cost === null ? null : b.money.measuredCents - cost;
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { timeZone: timezone, month: 'short', day: 'numeric' });

  const thisMonth = new Date().toLocaleDateString('en-CA', { timeZone: timezone }).slice(0, 7);
  const active = b.trend.filter((t) => t.totalCents > 0 && !t.month.startsWith(thisMonth)); // a month still in progress is not "low"
  const low = active.length >= 3 ? active.reduce((a, t) => (t.measuredCents < a.measuredCents ? t : a)) : null;
  const others = low ? (active.reduce((n, t) => n + t.measuredCents, 0) - low.measuredCents) / (active.length - 1) : 0;
  const drop = low && others > 0 ? Math.round((1 - low.measuredCents / others) * 100) : 0;

  const summary = [
    `${company || 'Value'} statement, ${monthLabel(b.window.month)}`,
    `Measured: ${money(b.money.measuredCents)}`,
    `Estimated (separate): ${money(b.money.estimatedCents)}`,
    ...(cost !== null && net !== null ? [`Plan: ${money(cost)}`, `Net measured value: ${money(net)}`] : []),
    'Revenue, not profit.',
  ].join('\n');

  const onCopy = () => {
    navigator.clipboard.writeText(summary).then(() => setCopy('done'), () => setCopy('failed'));
  };

  const num = 'whitespace-nowrap py-3 text-end';
  const row = 'border-t border-border';

  return (
    <section aria-labelledby="vs-statement" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="vs-statement" className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">{tr('Value statement', 'صورت‌حساب ارزش')} · {monthLabel(b.window.month)}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {company ? `${company}, ` : ''}{b.currency}. Revenue, not profit. Last updated {syncedAt.toLocaleString(undefined, { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })}.
          </p>
        </div>
        <Button size="sm" onClick={() => setSharing((v) => !v)} aria-expanded={sharing}><Share2 size={16} /> {tr('Share statement', 'اشتراک صورت‌حساب')}</Button>
      </div>

      {sharing && (
        <Card interactive={false} padding="md">
          <h3 className="text-base font-semibold text-text-primary">{tr('What gets copied', 'متنی که کپی می‌شود')}</h3>
          <p className="mt-1 text-sm text-text-secondary">{tr('Totals only. No customer names, phone numbers, addresses or invoice numbers.', 'فقط جمع‌ها. بدون نام مشتری، تلفن، نشانی یا شماره فاکتور.')}</p>
          <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-bg-tertiary p-3 text-sm text-text-primary">{summary}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onCopy}>{copy === 'done' ? <Check size={16} /> : <Copy size={16} />} {copy === 'done' ? 'Copied' : 'Copy summary'}</Button>
            <Button variant="ghost" size="sm" onClick={() => setSharing(false)}>Close</Button>
            {copy === 'failed' && <span role="alert" className="text-sm text-danger">{tr('Copy failed. Select the text and copy it.', 'کپی نشد. متن را انتخاب و کپی کنید.')}</span>}
          </div>
          {canShare && <ShareLink key={b.window.month} month={b.window.month} timezone={timezone} currency={b.currency} />}
        </Card>
      )}

      <Card interactive={false} padding="md">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Value statement lines</caption>
          <thead className="text-xs text-text-secondary">
            <tr><th scope="col" className="py-2 text-start font-medium">{tr('Line', 'ردیف')}</th><th scope="col" className="py-2 text-end font-medium">{tr('Amount', 'مبلغ')}</th></tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.feature} className={row}>
                <td className="py-3 pe-3">
                  <span className="text-text-primary">{l.label}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <Tag kind="measured" />
                    <button type="button" aria-expanded={why === l.feature} className="min-h-11 text-xs font-medium text-accent hover:underline"
                      onClick={() => { setWhy(why === l.feature ? null : l.feature); setRecordId(null); }}>{tr('Why this number?', 'چرا این عدد؟')}</button>
                  </span>
                </td>
                <td className={`${num} text-text-primary`}>{money(l.measuredCents)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-text-secondary font-semibold text-text-primary"><td className="py-3">{tr('Measured', 'اندازه‌گیری‌شده')}</td><td className={num}>{money(b.money.measuredCents)}</td></tr>
            <tr className={row}><td className="py-3 text-text-primary">{tr('Estimated, not added to net', 'تخمینی، در خالص حساب نمی‌شود')} <div className="mt-1"><Tag kind="estimated" /></div></td><td className={`${num} text-text-primary`}>{money(b.money.estimatedCents)}</td></tr>
            <tr className={row}><td className="py-3 text-text-primary">{tr('Time saved (estimated, never converted to money)', 'زمان صرفه‌جویی‌شده (تخمینی، به پول تبدیل نمی‌شود)')}</td><td className={`${num} text-text-primary`}>{formatHours(b.hours.totalMinutes)}</td></tr>
            {cost !== null && net !== null && (
              <>
                <tr className={row}><td className="py-3 text-text-primary">{tr('Vireek plan', 'اشتراک Vireek')}</td><td className={`${num} text-text-primary`}>−{money(cost)}</td></tr>
                <tr className="border-t-2 border-text-secondary font-semibold text-text-primary"><td className="py-3">{tr('Net measured value', 'خالص ارزش اندازه‌گیری‌شده')}</td><td className={num}>{money(net)}</td></tr>
              </>
            )}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-text-secondary">
          {costLine(b)}
          {b.cost.multiple !== null && ` Verified only: ${formatMultiple(b.cost.measuredMultiple)}. Including estimates: ${formatMultiple(b.cost.multiple)}.`}
        </p>
      </Card>

      {why && (
        <Card interactive={false} padding="md" onKeyDown={(e) => { if (e.key === 'Escape') setWhy(null); }}>
          <div className="flex items-center justify-between gap-3">
            <h3 ref={whyTitle} tabIndex={-1} className="text-base font-semibold text-text-primary">{tr('Why this number?', 'چرا این عدد؟')} {featureLabel(why)}</h3>
            <Button variant="ghost" size="sm" aria-label="Close" onClick={() => setWhy(null)}><X size={16} /></Button>
          </div>
          {!record ? (
            <p className="mt-2 text-sm text-text-secondary">These records are not in the loaded list. See every item below.</p>
          ) : (
            <div className="mt-3 grid gap-5 md:grid-cols-2">
              <div>
                <ul className="space-y-1">
                  {records.slice(0, RECORD_LIMIT).map((e) => (
                    <li key={e.id}>
                      <button type="button" aria-pressed={e.id === record.id} onClick={() => setRecordId(e.id)}
                        className={`flex min-h-11 w-full justify-between gap-3 rounded-lg border px-3 py-2 text-sm text-text-primary ${e.id === record.id ? 'border-accent bg-bg-tertiary' : 'border-transparent'}`}>
                        <span>{date(e.occurred_at)}</span><span className="tabular-nums">{money(e.amount)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {records.length > RECORD_LIMIT && <p className="mt-2 text-xs text-text-secondary">{records.length - RECORD_LIMIT} more in the full list below.</p>}
              </div>
              <div>
                <p className="text-sm text-text-secondary">{record.method_note}</p>
                <ol className="mt-3 space-y-2">
                  {STAGES.map((stage) => {
                    const ok = provenStages(record).has(stage);
                    return (
                      <li key={stage} className="flex items-center gap-3 text-sm">
                        <span aria-hidden className={`h-2.5 w-2.5 rounded-full border-2 ${ok ? 'border-success bg-success' : 'border-border'}`} />
                        <span className={ok ? 'text-text-primary' : 'text-text-secondary'}>{stage}{ok ? '' : ' (not linked on this record)'}</span>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button variant="secondary" size="sm" onClick={() => onOpenEvent(record)}>{tr('Details and challenge', 'جزئیات و اعتراض')}</Button>
                  {evidencePath(record.evidence_ref) && <Link to={evidencePath(record.evidence_ref)!} className="text-sm font-medium text-accent hover:underline">{tr('Open record', 'باز کردن رکورد')}</Link>}
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {low && drop >= 25 && (
        <p className="rounded-xl bg-warning-subtle p-4 text-sm text-warning">
          {tr(`Lowest month: ${low.label}, ${money(low.measuredCents)} measured, ${drop}% below the average of the other months.`,
            `کم‌ترین ماه: ${low.label}، ${money(low.measuredCents)} اندازه‌گیری‌شده، ${drop}٪ پایین‌تر از میانگین ماه‌های دیگر.`)}
        </p>
      )}

      {wins.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold text-text-primary">{tr('Closed wins', 'پیروزی‌های بسته‌شده')}</h3>
          <ul className="mt-3 grid gap-4 sm:grid-cols-3">
            {wins.map((w) => (
              <li key={w.id} className="rounded-xl border border-border border-s-4 border-s-accent bg-bg-secondary p-4">
                <p className="text-2xl font-bold tabular-nums text-text-primary">{money(w.amount)}</p>
                <p className="mt-1 text-sm text-text-secondary">{featureLabel(w.source_feature)}, {date(w.occurred_at)}</p>
                <button type="button" className="mt-2 min-h-11 text-sm font-medium text-accent hover:underline" onClick={() => onOpenEvent(w)}>{tr('View evidence', 'مشاهده مدرک')}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
