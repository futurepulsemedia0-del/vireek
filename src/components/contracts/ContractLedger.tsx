import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { precheckInvoice, type PrecheckResult } from '@/lib/commercialCash';
import { approveSlaCredit, isRenewalDue, loadLedger, type Ledger, type LedgerRow, type SlaState } from '@/lib/contractLedger';

const NS = 'contractLedger';
const en = {
  sla: 'SLA compliance this month', near: 'Near breach', breached: 'Breached', loss: 'Losing money', ren: 'Renewals due',
  title: 'Contract ledger', hint: 'Select a card to filter. Margin is estimated until all job costs close.',
  search: 'Search contract or account', clear: 'Clear filters', id: 'Contract', account: 'Account', type: 'Type', revenue: 'Revenue / yr',
  margin: 'Margin (est.)', state: 'SLA', ends: 'Ends', ok: 'On track', results: 'Results: {{count}}', none: 'No contracts match.',
  lowData: 'Little history', loading: 'Loading contracts…', failed: 'Could not load the ledger.', retry: 'Try again',
  noTimers: 'SLA timers are unavailable, so near-breach status is not shown.',
  types: { service_agreement: 'Service agreement', maintenance_contract: 'Maintenance', msa: 'MSA', sla_only: 'SLA only', other: 'Other' },
  inv: 'Invoice check', invHint: 'Draft invoices for contract customers, checked against approvals and POs.',
  run: 'Check against POs', running: 'Checking…', invOk: 'Ready: {{count}}', invBad: 'Need attention: {{count}}', invEmpty: 'No draft invoices to check.',
  invNone: 'No billing rule: {{count}}', invFail: 'The check could not run.', open: 'Open invoice',
  reasons: { missing_po: 'No purchase order on file', over_approved_amount: 'Over the approved amount', missing_completion_proof: 'Completion proof is missing' },
  renTitle: 'Renewals', renHint: 'Start 90, 60 or 30 days before the end date.', renNone: 'No renewals in the next 90 days.', days: 'Days left: {{count}}', prepare: 'Prepare renewal',
  credit: 'SLA credit', approve: 'Approve {{amount}} credit', noCredit: 'No credit waiting for approval.', approved: 'Credit approved.',
  clauses: 'Clauses read from the document', noClauses: 'No clauses have been read yet.', verified: 'Verified', draft: 'Not yet verified',
  agreement: 'Open agreement to confirm clauses', manage: 'Manage contract', close: 'Close',
};
const fa: typeof en = {
  sla: 'انطباق SLA این ماه', near: 'نزدیک نقض', breached: 'نقض‌شده', loss: 'زیان‌ده', ren: 'تمدید در راه',
  title: 'دفتر قراردادها', hint: 'برای فیلتر، یکی از کارت‌ها را انتخاب کنید. تا بسته شدن هزینه‌ی همه‌ی کارها، حاشیه برآوردی است.',
  search: 'جستجوی قرارداد یا حساب', clear: 'پاک‌کردن فیلتر', id: 'قرارداد', account: 'حساب', type: 'نوع', revenue: 'درآمد سالانه',
  margin: 'حاشیه (برآوردی)', state: 'SLA', ends: 'پایان', ok: 'در مسیر', results: 'نتایج: {{count}}', none: 'قراردادی پیدا نشد.',
  lowData: 'سابقه‌ی کم', loading: 'در حال بارگذاری…', failed: 'بارگذاری دفتر ناموفق بود.', retry: 'تلاش دوباره',
  noTimers: 'تایمرهای SLA در دسترس نیستند؛ وضعیت «نزدیک نقض» نمایش داده نمی‌شود.',
  types: { service_agreement: 'قرارداد خدمات', maintenance_contract: 'نگهداری', msa: 'MSA', sla_only: 'فقط SLA', other: 'سایر' },
  inv: 'کنترل صورتحساب', invHint: 'پیش‌نویس‌های صورتحساب مشتریان قراردادی، در تطبیق با تأییدیه‌ها و PO.',
  run: 'تطبیق با PO', running: 'در حال بررسی…', invOk: 'آماده: {{count}}', invBad: 'نیازمند بررسی: {{count}}', invEmpty: 'پیش‌نویسی برای بررسی نیست.',
  invNone: 'بدون قاعده‌ی کنترل: {{count}}', invFail: 'بررسی انجام نشد.', open: 'باز کردن صورتحساب',
  reasons: { missing_po: 'سفارش خرید ثبت نشده', over_approved_amount: 'بیشتر از مبلغ تأییدشده', missing_completion_proof: 'مدرک انجام کار موجود نیست' },
  renTitle: 'تمدیدها', renHint: '۹۰، ۶۰ یا ۳۰ روز پیش از پایان شروع کنید.', renNone: 'در ۹۰ روز آینده تمدیدی نیست.', days: 'روز مانده: {{count}}', prepare: 'آماده‌سازی تمدید',
  credit: 'اعتبار SLA', approve: 'تأیید اعتبار {{amount}}', noCredit: 'اعتباری در انتظار تأیید نیست.', approved: 'اعتبار تأیید شد.',
  clauses: 'بندهای خوانده‌شده از سند', noClauses: 'هنوز بندی خوانده نشده است.', verified: 'تأییدشده', draft: 'تأیید نشده',
  agreement: 'باز کردن توافق‌نامه برای تأیید بندها', manage: 'مدیریت قرارداد', close: 'بستن',
};
i18n.addResourceBundle('en', NS, en, true, true);
i18n.addResourceBundle('fa', NS, fa, true, true);

type Filter = 'near' | 'breached' | 'loss' | 'ren' | null;
type SortKey = 'number' | 'customer' | 'type' | 'annualCents' | 'marginPct' | 'sla' | 'daysLeft';
const matches: Record<Exclude<Filter, null>, (r: LedgerRow) => boolean> = {
  near: (r) => r.sla === 'near', breached: (r) => r.sla === 'breached',
  loss: (r) => r.marginPct !== null && r.marginPct < 0, ren: isRenewalDue,
};
const card = 'rounded-2xl border border-border bg-bg-secondary p-4';
const btn = 'focus-ring inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border bg-bg-primary px-4 text-sm font-medium text-text-primary transition-transform active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none';
const primary = `${btn} !border-accent !bg-accent !text-on-accent`;
const tones = { ok: 'bg-success-subtle text-success', near: 'bg-warning-subtle text-warning', breached: 'bg-danger/10 text-danger' };
const marks = { ok: '●', near: '▲', breached: '■' };

interface Invoice { id: string; invoice_number: string | null; customer_name: string; result: PrecheckResult }
interface Terms { review_status: 'draft' | 'verified'; evidence: { field: string; quote: string }[] }

export function ContractLedger({ onManage, version }: { onManage: (id: string) => void; version: unknown }) {
  const { t, i18n: lang } = useTranslation(NS, { useSuspense: false });
  const { user, teamMember, isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const money = isOwner || Boolean(permissions.can_view_billing);
  const [data, setData] = useState<Ledger | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'annualCents', dir: -1 });
  const [openId, setOpenId] = useState<string | null>(null);
  const [terms, setTerms] = useState<Terms | null>(null);
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const locale = lang.language?.startsWith('fa') ? 'fa-IR' : 'en-US';

  const reload = useCallback(() => {
    setFailed(false);
    loadLedger(money).then(setData, () => setFailed(true));
  }, [money]);
  useEffect(reload, [reload, version]);

  useEffect(() => {
    setTerms(null);
    if (!openId) return;
    let live = true;
    // A native modal dialog gives the focus trap, Escape and focus return.
    dialog.current?.showModal();
    supabase.from('contract_intelligence_profiles').select('review_status, evidence').eq('contract_id', openId).maybeSingle()
      .then(({ data: d }) => { if (live) setTerms(d as Terms | null); });
    return () => { live = false; };
  }, [openId]);

  if (failed) return <div role="alert" className={`${card} mb-6 text-sm text-danger`}>{t('failed')} <button type="button" className={btn} onClick={reload}>{t('retry')}</button></div>;
  if (!data) return <div role="status" className={`${card} mb-6 animate-pulse text-sm text-text-secondary`}>{t('loading')}</div>;

  const num = (v: number) => new Intl.NumberFormat(locale).format(v);
  const usd = (c: number | null) => c === null ? '—' : new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(c / 100);
  const pct = (v: number | null) => v === null ? '—' : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(v / 100);
  const date = (d: string | null) => d ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(d)) : '—';
  const chip = (s: SlaState) => <span className={`inline-flex gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${tones[s]}`}><span aria-hidden="true">{marks[s]}</span>{t(s)}</span>;

  const q = query.trim().toLowerCase();
  const rows = data.rows
    .filter((r) => (!filter || matches[filter](r)) && `${r.number} ${r.name} ${r.customer}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x > y ? 1 : -1) * sort.dir;
    });
  const open = data.rows.find((r) => r.id === openId);
  const renewals = data.rows.filter(isRenewalDue).sort((a, b) => a.daysLeft! - b.daysLeft!);
  const credit = open?.creditable.reduce((s, b) => s + (b.penalty_amount_cents ?? 0), 0) ?? 0;

  const approve = async () => {
    if (!open || !user) return;
    setBusy(true);
    const { error } = await approveSlaCredit(teamMember?.account_owner_id ?? user.id, open);
    toast(error ?? t('approved'), error ? 'error' : 'success');
    reload();
    setBusy(false);
  };

  const check = async () => {
    setBusy(true);
    try {
      const ids = [...new Set(data.rows.flatMap((r) => r.customerId ?? []))];
      const res = await supabase.from('invoices').select('id, invoice_number, customer_name').eq('status', 'draft')
        .in('customer_id', ids).order('created_at', { ascending: false }).limit(65);
      if (res.error) throw res.error;
      const list = (res.data ?? []) as Omit<Invoice, 'result'>[];
      const out: Invoice[] = [];
      for (let i = 0; i < list.length; i += 5) {
        out.push(...await Promise.all(list.slice(i, i + 5).map(async (v) => ({ ...v, result: await precheckInvoice(v.id) }))));
      }
      setInvoices(out);
    } catch {
      setInvoices(null);
      toast(t('invFail'), 'error');
    }
    setBusy(false);
  };

  const kpis: [Filter, string, string][] = [
    [null, pct(data.compliancePct), t('sla')],
    ['near', data.timersAvailable ? num(data.rows.filter(matches.near).length) : '—', t('near')],
    ['breached', num(data.rows.filter(matches.breached).length), t('breached')],
    ['loss', money ? num(data.rows.filter(matches.loss).length) : '—', t('loss')],
    ['ren', num(renewals.length), t('ren')],
  ];
  const cols: [SortKey, string][] = [['number', 'id'], ['customer', 'account'], ['type', 'type'], ['annualCents', 'revenue'], ['marginPct', 'margin'], ['sla', 'state'], ['daysLeft', 'ends']];
  const bad = invoices?.filter((v) => v.result.blocked || v.result.warnings?.length) ?? [];
  const unchecked = invoices?.filter((v) => !v.result.applies).length ?? 0;

  return (
    <div dir={lang.dir()} className="mb-8 space-y-6 tabular-nums">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map(([key, value, label]) => (
          <button key={label} type="button" disabled={!key} aria-pressed={key ? filter === key : undefined}
            onClick={() => setFilter(filter === key ? null : key)}
            className={`focus-ring ${card} text-start ${key && filter === key ? '!border-accent ring-1 ring-accent' : ''}`}>
            <span className="block font-display text-3xl text-text-primary">{value}</span>
            <span className="text-xs text-text-secondary">{label}</span>
          </button>
        ))}
      </div>

      <section className={card}>
        <h2 className="font-sans text-base font-semibold text-text-primary">{t('title')}</h2>
        <p className="mb-3 text-xs text-text-secondary">{t('hint')}</p>
        {!data.timersAvailable && <p className="mb-3 text-xs text-warning">{t('noTimers')}</p>}
        <div className="mb-3 flex flex-wrap gap-2">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} aria-label={t('search')}
            className="focus-ring min-h-[44px] min-w-[180px] flex-1 rounded-xl border border-border bg-bg-primary px-3 text-sm text-text-primary" />
          <button type="button" className={btn} onClick={() => { setQuery(''); setFilter(null); }}>{t('clear')}</button>
        </div>
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead className="sticky top-0 bg-bg-secondary text-xs text-text-secondary">
              <tr>{cols.map(([key, label]) => (
                <th key={key} scope="col" className="px-3 py-2 text-start font-medium" aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="focus-ring min-h-[24px]" onClick={() => setSort({ key, dir: sort.key === key && sort.dir > 0 ? -1 : 1 })}>{t(label)}</button>
                </th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer whitespace-nowrap border-t border-border text-text-primary hover:bg-bg-tertiary">
                  <td className="px-3 py-2"><button type="button" className="focus-ring underline-offset-2 hover:underline"><bdi>{r.number}</bdi></button></td>
                  <td className="px-3 py-2"><bdi>{r.customer}</bdi></td>
                  <td className="px-3 py-2">{t(`types.${r.type}`)}</td>
                  <td className="px-3 py-2">{usd(r.annualCents)}</td>
                  <td className={`px-3 py-2 ${r.marginPct !== null && r.marginPct < 0 ? 'text-danger' : ''}`}>{pct(r.marginPct)}{r.lowData && r.marginPct !== null && <span className="block text-xs text-text-secondary">{t('lowData')}</span>}</td>
                  <td className="px-3 py-2">{chip(r.sla)}</td>
                  <td className="px-3 py-2">{date(r.endDate)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={7} className="p-6 text-center text-text-secondary">{t('none')}</td></tr>}
            </tbody>
          </table>
        </div>
        <p role="status" className="mt-2 text-xs text-text-secondary">{t('results', { count: rows.length })}</p>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        {money && (
          <section className={card}>
            <h2 className="font-sans text-base font-semibold text-text-primary">{t('inv')}</h2>
            <p className="mb-3 text-xs text-text-secondary">{t('invHint')}</p>
            <button type="button" className={primary} disabled={busy} onClick={check}>{busy ? t('running') : t('run')}</button>
            {invoices && !invoices.length && <p className="mt-3 text-sm text-text-secondary">{t('invEmpty')}</p>}
            {Boolean(invoices?.length) && <p className="mt-3 flex gap-2 text-xs"><span className={`rounded-md px-2 py-0.5 ${tones.ok}`}>{t('invOk', { count: invoices!.length - bad.length - unchecked })}</span><span className={`rounded-md px-2 py-0.5 ${tones.breached}`}>{t('invBad', { count: bad.length })}</span>{unchecked > 0 && <span className="rounded-md bg-bg-tertiary px-2 py-0.5">{t('invNone', { count: unchecked })}</span>}</p>}
            {bad.map((v) => (
              <div key={v.id} className="mt-2 rounded-xl border border-border p-3 text-sm text-text-primary">
                <bdi className="font-medium">{v.invoice_number ?? v.id.slice(0, 8)} · {v.customer_name}</bdi>
                {[...v.result.reasons, ...v.result.warnings].map((x) => <p key={x.code} className="text-xs text-text-secondary">{t(`reasons.${x.code}`)}</p>)}
                <Link className="focus-ring text-xs text-accent underline" to={`/dashboard/invoicing/${v.id}`}>{t('open')}</Link>
              </div>
            ))}
          </section>
        )}
        <section className={card}>
          <h2 className="font-sans text-base font-semibold text-text-primary">{t('renTitle')}</h2>
          <p className="mb-3 text-xs text-text-secondary">{t('renHint')}</p>
          {!renewals.length && <p className="text-sm text-text-secondary">{t('renNone')}</p>}
          {renewals.map((r) => (
            <div key={r.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm text-text-primary">
              <span><bdi>{r.number} · {r.customer}</bdi><span className={`mt-1 block text-xs ${r.daysLeft! <= 60 ? 'text-warning' : 'text-text-secondary'}`}>{t('days', { count: r.daysLeft! })}</span></span>
              <Link className={btn} to={`/dashboard/agreements/${r.id}`}>{t('prepare')}</Link>
            </div>
          ))}
        </section>
      </div>

      {open && (
        <dialog ref={dialog} dir={lang.dir()} aria-labelledby="ledger-drawer" onClose={() => setOpenId(null)}
          className="fixed inset-y-0 end-0 start-auto m-0 h-full max-h-full w-full max-w-md overflow-auto border-s border-border bg-bg-secondary p-5 text-text-primary backdrop:bg-black/40">
          <h2 id="ledger-drawer" className="mb-2 font-display text-xl"><bdi>{open.number} · {open.customer}</bdi></h2>
          <p className="mb-3">{chip(open.sla)}</p>
          <p className="text-sm">{t('margin')}: <strong>{pct(open.marginPct)}</strong></p>
          {money && <>
            <h3 className="mb-2 mt-4 text-sm font-semibold">{t('credit')}</h3>
            {credit > 0
              ? <button type="button" className={primary} disabled={busy} onClick={approve}>{t('approve', { amount: usd(credit) })}</button>
              : <p className="text-xs text-text-secondary">{t('noCredit')}</p>}
          </>}
          <h3 className="mb-2 mt-4 text-sm font-semibold">{t('clauses')}</h3>
          {terms?.evidence?.length ? <>
            <p className={`text-xs ${terms.review_status === 'verified' ? 'text-success' : 'text-warning'}`}>{t(terms.review_status)}</p>
            {terms.evidence.map((e, i) => <blockquote key={i} dir="auto" className="my-2 rounded-xl border border-border p-3 text-xs text-text-secondary">{e.quote}</blockquote>)}
          </> : <p className="text-xs text-text-secondary">{t('noClauses')}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Link className={btn} to={`/dashboard/agreements/${open.id}`}>{t('agreement')}</Link>
            <button type="button" className={btn} onClick={() => { dialog.current?.close(); onManage(open.id); }}>{t('manage')}</button>
            <button type="button" className={btn} onClick={() => dialog.current?.close()}>{t('close')}</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
