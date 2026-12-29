import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmbeddedLayoutContext } from '@/components/EmbeddedLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useDocumentsScope } from '@/hooks/useDocumentsScope';
import { createQuoteFromInspection, downloadCsv } from '@/lib/complianceActions';
import { deleteDocument, fetchDocuments } from '@/lib/documentsApi';
import { DOCUMENT_CATEGORY_LABELS, EXPIRY_STATE_LABELS, EXPIRY_STATE_STYLES, getExpiryState } from '@/lib/documents';
import { RESULT_LABEL, STATUS_LABEL, canManageInspectionReports, getReport, listReports } from '@/lib/inspectionReports';
import { PERMIT_TYPE_LABELS, STATUS_META, fetchAllPermits, fetchPermitAuthorities, fetchPermitEvents, isFollowUpDue } from '@/lib/permitTransactions';
import { SIGNATURE_STATUS_COLORS, SIGNATURE_STATUS_LABELS, getSignLink, getSignatureEvents, listSignatureRequests, voidSignatureRequest } from '@/lib/signatures';

const FormBuilder = lazy(() => import('@/pages/FormBuilderPage').then((m) => ({ default: m.FormBuilderPage })));
const Gallery = lazy(() => import('@/pages/GalleryPage').then((m) => ({ default: m.GalleryPage })));

const TABS = ['documents', 'builder', 'inspections', 'permits', 'media', 'signatures'] as const;
type Tab = (typeof TABS)[number];

interface Row {
  id: string;
  title: string;
  sub: string;
  date: string;
  status: string;
  tone: string;
  attention: boolean;
  href?: string;
  signers?: { id: string; name: string; link: string }[];
  voidable?: boolean;
  fields: [string, string | null | undefined][];
}

const COPY = {
  en: { title: 'Documents, Forms, Inspections & Permits', documents: 'Documents', inspections: 'Inspections', permits: 'Permits', signatures: 'Signatures', builder: 'Form builder', history: 'History', done: 'Done', failed: 'Failed', remove: 'Delete', void: 'Void', confirm: 'Confirm, this cannot be undone', selectAll: 'Select all', toQuote: 'Create draft quote', quoteMade: 'Draft quote created. Set the prices.', quoteExists: 'A quote for this inspection already exists.', noFailed: 'This report has no failed items.', actionError: 'The action failed.', sign: 'Sign', copyLink: 'Copy link', copied: 'Link copied.', media: 'Media', search: 'Search', attention: 'Needs attention', name: 'Name', status: 'Status', date: 'Date', open: 'Open', retry: 'Retry', error: 'This section could not be loaded.', empty: 'Nothing here yet.', none: 'No matching records.', pick: 'Select a record to see its details.' },
  fa: { title: 'اسناد، فرم‌ها، بازرسی‌ها و مجوزها', documents: 'اسناد', inspections: 'بازرسی‌ها', permits: 'مجوزها', signatures: 'امضاها', builder: 'فرم‌ساز', history: 'تاریخچه', done: 'انجام شد', failed: 'ناموفق', remove: 'حذف', void: 'ابطال', confirm: 'تأیید؛ قابل بازگشت نیست', selectAll: 'انتخاب همه', toQuote: 'ساخت پیش‌نویس پیش‌فاکتور', quoteMade: 'پیش‌نویس ساخته شد. قیمت‌ها را وارد کنید.', quoteExists: 'برای این بازرسی قبلاً پیش‌فاکتور ساخته شده است.', noFailed: 'این گزارش مورد ردشده ندارد.', actionError: 'عملیات ناموفق بود.', sign: 'امضا', copyLink: 'کپی لینک', copied: 'لینک کپی شد.', media: 'رسانه', search: 'جستجو', attention: 'نیازمند توجه', name: 'نام', status: 'وضعیت', date: 'تاریخ', open: 'باز کردن', retry: 'تلاش دوباره', error: 'بارگذاری این بخش ناموفق بود.', empty: 'هنوز موردی ثبت نشده است.', none: 'موردی مطابق پیدا نشد.', pick: 'برای دیدن جزئیات، یک مورد را انتخاب کنید.' },
};

const CHIP = 'inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2 text-xs font-medium';
const CARD = 'min-w-0 rounded-xl border border-border bg-bg-secondary p-4 shadow-[0_1px_1px_rgb(20_20_19/0.03),0_6px_20px_-14px_rgb(20_20_19/0.22)]';
const TAB = 'focus-ring min-h-11 whitespace-nowrap border-b-2 px-3.5 text-sm font-medium';

type ListTab = Exclude<Tab, 'builder' | 'media'>;

function History({ kind, id, locale, title }: { kind: 'inspections' | 'permits' | 'signatures'; id: string; locale: string; title: string }) {
  const [items, setItems] = useState<{ id: string; event_type: string; created_at: string }[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    (kind === 'permits' ? fetchPermitEvents(id) : kind === 'signatures' ? getSignatureEvents(id) : getReport(id).then(({ report: r }) =>
      ([['inspected', r.inspected_at], ['published', r.published_at], ['signed', r.signed_at]] as const)
        .flatMap(([event_type, at]) => (at ? [{ id: event_type, event_type, created_at: at }] : []))))
      .then((e) => live && setItems(e))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [kind, id]);
  if (!failed && !items.length) return null;
  return (
    <div className="mb-3">
      <h3 className="mb-2 text-sm font-semibold text-text-primary">{title}</h3>
      {failed ? <p role="alert" className="text-sm text-danger">—</p> : (
        <ol className="grid gap-3 border-s border-border ps-4">
          {items.map((e) => (
            <li key={e.id} className="text-sm text-text-primary">
              {e.event_type.replace(/_/g, ' ')}
              <div className="text-xs text-text-secondary">{new Date(e.created_at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const BTN = 'focus-ring min-h-11 rounded-lg border border-border bg-bg-secondary px-3 text-sm font-medium disabled:opacity-50';

async function loadRows(tab: ListTab, ownerId: string): Promise<Row[]> {
  if (tab === 'documents') {
    return (await fetchDocuments(ownerId)).map((d) => {
      const state = getExpiryState(d.expires_on, d.alert_days);
      return {
        id: d.id, title: d.title, sub: DOCUMENT_CATEGORY_LABELS[d.category], date: d.expires_on ?? '',
        status: EXPIRY_STATE_LABELS[state], tone: EXPIRY_STATE_STYLES[state],
        attention: state === 'expired' || state === 'expiring', href: '/dashboard/documents',
        fields: [['Reference', d.reference_number], ['Issuer', d.issuer], ['Issued', d.issued_on], ['Expires', d.expires_on], ['File', d.current_file_name], ['Versions', String(d.version_count)], ['Notes', d.notes]],
      };
    });
  }
  if (tab === 'inspections') {
    return (await listReports()).map((r) => ({
      id: r.id, title: r.title, sub: `${r.report_number} · ${r.customer_name}`, date: r.inspected_at,
      status: STATUS_LABEL[r.status],
      tone: r.overall_result === 'fail' ? 'bg-danger/10 text-danger' : r.status === 'signed' ? 'bg-success-subtle text-success' : 'bg-bg-tertiary text-text-secondary',
      attention: r.overall_result === 'fail' || r.overall_result === 'attention', href: `/dashboard/inspection-reports/${r.id}`,
      fields: [['Result', r.overall_result ? RESULT_LABEL[r.overall_result] : null], ['Service', r.service_type], ['Address', r.address], ['Published', r.published_at?.slice(0, 10)], ['Signed', r.signed_at?.slice(0, 10)]],
    }));
  }
  if (tab === 'permits') {
    const soon = Date.now() + 30 * 864e5;
    const [permits, authorities] = await Promise.all([fetchAllPermits(), fetchPermitAuthorities()]);
    const turnaround = new Map(authorities.map((a) => [a.id, a.typical_turnaround_days]));
    return permits.map((p) => ({
      id: p.id, title: PERMIT_TYPE_LABELS[p.permit_type], sub: p.jobs?.customer_name ?? '—', date: p.expires_at ?? p.created_at,
      status: STATUS_META[p.status].label, tone: STATUS_META[p.status].className,
      attention: p.status === 'corrections_required' || isFollowUpDue(p, turnaround.get(p.authority_id ?? '')) || (!p.closed_at && !!p.expires_at && Date.parse(p.expires_at) <= soon), href: '/dashboard/permits',
      fields: [['Permit number', p.permit_number], ['Reference', p.reference_number], ['Address', p.jobs?.address], ['Submitted', p.submitted_at?.slice(0, 10)], ['Issued', p.issued_at?.slice(0, 10)], ['Expires', p.expires_at?.slice(0, 10)], ['Missing', p.readiness?.missing?.join(', ')]],
    }));
  }
  return (await listSignatureRequests()).map((s) => ({
    id: s.id, title: s.title, sub: s.document_type, date: s.created_at,
    status: SIGNATURE_STATUS_LABELS[s.status], tone: SIGNATURE_STATUS_COLORS[s.status],
    attention: s.status === 'declined' || s.status === 'expired',
    voidable: !['completed', 'voided', 'declined', 'expired'].includes(s.status),
    signers: (s.signers ?? []).filter((x) => x.status !== 'signed' && x.status !== 'declined').map((x) => ({ id: x.id, name: x.name, link: getSignLink(x.signer_token) })),
    fields: [['Summary', s.document_summary], ['Sent', s.sent_at?.slice(0, 10)], ['Completed', s.completed_at?.slice(0, 10)], ['Decline reason', s.decline_reason], ...(s.signers ?? []).map((x): [string, string] => [x.name, x.status])],
  }));
}

export function ComplianceWorkspacePage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const t = COPY[fa ? 'fa' : 'en'];
  const { isOwner, permissions } = useAuth();
  const { accountOwnerId } = useDocumentsScope();
  const canInspect = canManageInspectionReports(isOwner, permissions);
  const tabs = TABS.filter((x) => x !== 'inspections' || canInspect);

  const [params, setParams] = useSearchParams();
  const tab: Tab = tabs.find((x) => x === params.get('tab')) ?? 'documents';
  const [data, setData] = useState<{ key: string; rows: Row[] | null; failed: boolean }>({ key: '', rows: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [sort, setSort] = useState<{ by: 'title' | 'status' | 'date'; dir: 1 | -1 }>({ by: 'date', dir: -1 });
  const [selected, setSelected] = useState<string | null>(null);
  const embedded = tab === 'builder' || tab === 'media';
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; href?: string } | null>(null);
  const key = `${accountOwnerId}:${tab}:${attempt}`;

  useEffect(() => {
    if (!accountOwnerId || tab === 'builder' || tab === 'media') return;
    let live = true;
    loadRows(tab, accountOwnerId)
      .then((rows) => live && setData({ key, rows, failed: false }))
      .catch(() => live && setData({ key, rows: null, failed: true }));
    return () => { live = false; };
  }, [accountOwnerId, tab, key]);

  const loading = data.key !== key;
  const rows = useMemo(() => (loading ? [] : data.rows ?? []), [loading, data.rows]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => (!onlyAttention || r.attention) && (!q || `${r.title} ${r.sub}`.toLowerCase().includes(q)))
      .sort((a, b) => a[sort.by].localeCompare(b[sort.by]) * sort.dir);
  }, [rows, query, onlyAttention, sort]);
  const current = visible.find((r) => r.id === selected);
  const day = useCallback((v: string) => (v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString(i18n.language, { dateStyle: 'medium' }) : '—'), [i18n.language]);

  const open = (next: Tab) => { setSelected(null); setChecked(new Set()); setConfirming(false); setNotice(null); setQuery(''); setOnlyAttention(false); setParams({ tab: next }); };
  const onRowKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(id); }
  };

  const picked = visible.filter((r) => checked.has(r.id));
  const removable = tab === 'documents' ? picked : tab === 'signatures' ? picked.filter((r) => r.voidable) : [];
  const toggle = (id: string) => { setConfirming(false); setChecked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; }); };

  const removePicked = async () => {
    setBusy(true);
    const results = await Promise.allSettled(removable.map((r) => (tab === 'documents' ? deleteDocument(r.id) : voidSignatureRequest(r.id))));
    const bad = results.filter((x) => x.status === 'rejected').length;
    setNotice({ text: `${t.done}: ${results.length - bad}${bad ? ` · ${t.failed}: ${bad}` : ''}`, bad: bad > 0 });
    setChecked(new Set()); setSelected(null); setConfirming(false); setBusy(false); setAttempt((n) => n + 1);
  };
  const makeQuote = async (id: string) => {
    if (!accountOwnerId) return;
    setBusy(true); setNotice(null);
    try {
      const q = await createQuoteFromInspection(id, accountOwnerId);
      setNotice({ text: q.existing ? t.quoteExists : t.quoteMade, href: '/dashboard/quotes' });
    } catch (e) {
      setNotice({ text: e instanceof Error && e.message === 'NO_FAILED_ITEMS' ? t.noFailed : t.actionError, bad: true });
    } finally {
      setBusy(false);
    }
  };
  const copy = (link: string) => navigator.clipboard.writeText(link).then(() => setNotice({ text: t.copied }), () => setNotice({ text: t.actionError, bad: true }));

  return (
    <DashboardLayout activeLabel="Compliance Workspace">
      <div dir={fa ? 'rtl' : 'ltr'} className="mx-auto max-w-[1360px] px-4 pb-20 pt-5 tabular-nums sm:px-6">
        <h1 className="mb-3 text-balance text-xl font-semibold text-text-primary">{t.title}</h1>
        {!embedded && !loading && !data.failed && (
          <div className="mb-3 flex flex-wrap gap-2">
            <span className={`${CHIP} bg-bg-secondary text-text-primary`}>{t[tab]}: {rows.length}</span>
            <span className={`${CHIP} bg-warning-subtle text-warning`}>{t.attention}: {rows.filter((r) => r.attention).length}</span>
          </div>
        )}
        <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border">
          {tabs.map((x) => (
            <button key={x} type="button" aria-current={x === tab ? 'page' : undefined} onClick={() => open(x)}
              className={`${TAB} ${x === tab ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary'}`}>{t[x]}</button>
          ))}
        </nav>

        {embedded ? (
          <EmbeddedLayoutContext.Provider value={true}>
            <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />}>
              {tab === 'builder' ? <FormBuilder /> : <Gallery />}
            </Suspense>
          </EmbeddedLayoutContext.Provider>
        ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className={CARD} aria-busy={loading}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search}
                className="focus-ring min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary" />
              <button type="button" aria-pressed={onlyAttention} onClick={() => setOnlyAttention((v) => !v)}
                className={`focus-ring min-h-11 rounded-lg border px-3.5 text-sm font-medium ${onlyAttention ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-primary'}`}>{t.attention}</button>
            </div>

            {notice && (
              <p role="status" className={`mb-3 text-sm ${notice.bad ? 'text-danger' : 'text-success'}`}>
                {notice.text} {notice.href && <Link to={notice.href} className="underline">{t.open}</Link>}
              </p>
            )}
            {picked.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg-tertiary p-2">
                <span className="text-sm text-text-primary">{picked.length}</span>
                <button type="button" className={BTN} onClick={() => downloadCsv(`${tab}.csv`, [[t.name, '', t.status, t.date], ...picked.map((r) => [r.title, r.sub, r.status, r.date])])}>CSV</button>
                {removable.length > 0 && (
                  <button type="button" disabled={busy} className={`${BTN} text-danger`} onClick={() => (confirming ? void removePicked() : setConfirming(true))}>
                    {confirming ? t.confirm : tab === 'documents' ? t.remove : t.void} ({removable.length})
                  </button>
                )}
              </div>
            )}

            {loading ? (
              <div className="grid gap-2">{[0, 1, 2, 3].map((n) => <div key={n} className="h-11 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />)}</div>
            ) : data.failed ? (
              <div role="alert" className="py-10 text-center text-sm text-danger">
                <p className="mb-3">{t.error}</p>
                <button type="button" onClick={() => setAttempt((n) => n + 1)} className="focus-ring min-h-11 rounded-lg border border-border px-4 text-text-primary">{t.retry}</button>
              </div>
            ) : !visible.length ? (
              <p role="status" className="py-10 text-center text-sm text-text-secondary">{rows.length ? t.none : t.empty}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th className="w-10 border-b border-border p-2">
                        <input type="checkbox" aria-label={t.selectAll} checked={picked.length === visible.length} onChange={(e) => { setConfirming(false); setChecked(new Set(e.target.checked ? visible.map((r) => r.id) : [])); }} />
                      </th>
                      {([['title', t.name], ['status', t.status], ['date', t.date]] as const).map(([by, label]) => (
                        <th key={by} aria-sort={sort.by === by ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className="border-b border-border p-2 text-start text-xs font-medium text-text-secondary">
                          <button type="button" className="focus-ring min-h-6" onClick={() => setSort((s) => ({ by, dir: s.by === by && s.dir === 1 ? -1 : 1 }))}>
                            {label}{sort.by === by ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr key={r.id} tabIndex={0} aria-selected={r.id === selected} onClick={() => setSelected(r.id)} onKeyDown={(e) => onRowKey(e, r.id)}
                        className={`focus-ring cursor-pointer border-b border-border ${r.id === selected ? 'bg-accent/10' : 'hover:bg-bg-tertiary'}`}>
                        <td className="p-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={r.title} checked={checked.has(r.id)} onChange={() => toggle(r.id)} />
                        </td>
                        <td className="p-2"><div className="font-medium text-text-primary">{r.title}</div><div className="text-xs text-text-secondary">{r.sub}</div></td>
                        <td className="p-2"><span className={`${CHIP} ${r.tone}`}>{r.status}</span></td>
                        <td className="whitespace-nowrap p-2 text-text-secondary">{day(r.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <aside className={CARD} aria-live="polite">
            {!current ? <p className="text-sm text-text-secondary">{t.pick}</p> : (
              <>
                <h2 className="mb-2 break-words text-base font-semibold text-text-primary">{current.title}</h2>
                <span className={`${CHIP} ${current.tone}`}>{current.status}</span>
                <dl className="my-3">
                  {current.fields.filter(([, v]) => v).map(([k, v], n) => (
                    <div key={n} className="flex justify-between gap-3 border-b border-border py-2.5 text-sm last:border-0">
                      <dt className="text-text-secondary">{k}</dt><dd className="min-w-0 break-words text-end text-text-primary">{v}</dd>
                    </div>
                  ))}
                </dl>
                {tab !== 'documents' && !embedded && <History key={current.id} kind={tab} id={current.id} locale={i18n.language} title={t.history} />}
                {tab === 'inspections' && current.attention && (
                  <button type="button" disabled={busy} onClick={() => void makeQuote(current.id)} className={`${BTN} mb-2 me-2`}>{t.toQuote}</button>
                )}
                {current.signers?.map((s) => (
                  <div key={s.id} className="mb-2 flex flex-wrap items-center gap-2 text-sm text-text-primary">
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    {current.voidable && (
                      <>
                        <a href={s.link} target="_blank" rel="noreferrer" className={`${BTN} inline-flex items-center`}>{t.sign}</a>
                        <button type="button" className={BTN} onClick={() => void copy(s.link)}>{t.copyLink}</button>
                      </>
                    )}
                  </div>
                ))}
                {current.href && <Link to={current.href} className="focus-ring inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent">{t.open}</Link>}
              </>
            )}
          </aside>
        </div>
        )}
      </div>
    </DashboardLayout>
  );
}
