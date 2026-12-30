import { Fragment, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import type { AuditEntry, AuditStatus } from '../types';
import { AUDIT_STATUSES } from '../types';
import { actionLabel } from '../api.map';
import { filterAudit, toCsv } from '../model';
import { btn, card, cx, field, Tag, useDebounced, useFormat } from '../ui';

const PAGE = 50;
export function AuditTable({ entries }: { entries: AuditEntry[] }) {
  const { t } = useTranslation('aigov'); const f = useFormat();
  const [status, setStatus] = useState<AuditStatus | ''>('');
  const [type, setType] = useState('');
  const [q, setQ] = useState(''); const dq = useDebounced(q, 250);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => filterAudit(entries, { status: status || undefined, type: type || undefined, q: dq }), [entries, status, type, dq]);
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ai-audit.csv'; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <section className={card} aria-labelledby="audit-h">
      <h2 id="audit-h" className="mb-3 text-base font-semibold">{t('audit.title')}</h2>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">{t('audit.status')}<br />
          <select className={field} value={status} onChange={(e) => { setStatus(e.target.value as AuditStatus | ''); setLimit(PAGE); }}>
            <option value="">{t('audit.all')}</option>{AUDIT_STATUSES.map((s) => <option key={s} value={s}>{t(`audit.statuses.${s}`)}</option>)}
          </select></label>
        <label className="text-sm">{t('audit.type')}<br />
          <select className={field} value={type} onChange={(e) => { setType(e.target.value); setLimit(PAGE); }}>
            <option value="">{t('audit.all')}</option>{[...new Set(entries.map((e) => e.type))].sort().map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </select></label>
        <label className="text-sm">{t('audit.search')}<br />
          <input type="search" className={field} value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} /></label>
        <span role="status" className="min-h-11 py-2.5 text-sm text-[rgb(var(--text-secondary))]">{t('audit.count', { count: rows.length })}</span>
        <button type="button" className={cx(btn, 'ms-auto')} onClick={exportCsv} disabled={rows.length === 0}>
          <Download size={16} strokeWidth={1.5} aria-hidden="true" />{t('audit.export')}</button>
      </div>
      {entries.length === 0 ? <p>{t('audit.empty')}</p> : rows.length === 0 ? <p>{t('audit.noMatch')}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead><tr className="text-xs text-[rgb(var(--text-secondary))]">
              {['id', 'action', 'status', 'at'].map((c) => (
                <th key={c} scope="col" className={'py-2 pe-3 text-start font-medium'}>{t(`audit.cols.${c}`)}</th>))}
            </tr></thead>
            <tbody>
              {rows.slice(0, limit).map((e) => (
                <Fragment key={e.id}>
                  <tr className="border-t border-[rgb(var(--border-default))]">
                    <td className="py-1 pe-3"><button type="button" className="min-h-11 underline" aria-expanded={open === e.id}
                      onClick={() => setOpen(open === e.id ? null : e.id)}>{e.id.slice(0, 8)}</button></td>
                    <td className="pe-3">{actionLabel(e.type)}</td>
                    <td className="pe-3"><Tag tone={e.status === 'executed' ? 'ok' : e.status === 'failed' || e.status === 'blocked' || e.status === 'rejected' ? 'no' : 'wait'}>{t(`audit.statuses.${e.status}`)}</Tag></td>
                    <td className="tabular-nums">{f.date(e.createdAt)}</td>
                  </tr>
                  {open === e.id && (
                    <tr><td colSpan={4} className="bg-[rgb(var(--bg-tertiary))] p-3">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        <dt>ID</dt><dd className="break-all">{e.id}</dd>
                        <dt>{t('audit.rule')}</dt><dd className="tabular-nums">{e.ruleVersion}</dd>
                        <dt>{t('audit.by')}</dt><dd>{t(`audit.deciders.${e.decidedBy}`)}</dd>
                        <dt>{t('audit.reason')}</dt><dd>{e.rejectReason ?? '—'}</dd>
                      </dl></td></tr>)}
                </Fragment>))}
            </tbody>
          </table>
          {rows.length > limit && <button type="button" className={cx(btn, 'mt-3')} onClick={() => setLimit((l) => l + PAGE)}>{t('audit.more')}</button>}
        </div>)}
    </section>
  );
}
