import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { exportToCsv } from '@/lib/csvExport';
import { fetchAgentActionLog, type AgentActionLogEntry } from '@/lib/agentGovernance';
import { fetchNetworkCalls, PAGE_SIZE } from '@/lib/agentCommerceApi';
import { auditRows, type AuditRow } from '@/lib/agentCommerce';
import type { AgentCallRow } from '@/lib/agentNetwork';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Blank, Chip, Heading, Note, Panel, statusTone, type TabProps } from './shared';

const ROW = 52;
const VIEW = 468;
const GRID = 'grid min-w-[640px] grid-cols-[1.4fr_1fr_1.4fr_1fr_90px] items-center gap-3 border-b border-border px-3 text-sm';

export function AuditTab({ data, lang }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const [extra, setExtra] = useState<{ calls: AgentCallRow[]; log: AgentActionLogEntry[] }>({ calls: [], log: [] });
  const [more, setMore] = useState({ calls: data.netCalls.length === PAGE_SIZE, log: data.log.length === PAGE_SIZE });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [top, setTop] = useState(0);

  const calls = [...data.netCalls, ...extra.calls];
  const log = [...data.log, ...extra.log];
  const rows = auditRows(calls, log);
  const start = Math.max(0, Math.min(Math.floor(top / ROW) - 4, rows.length - 1));
  const visible = rows.slice(start, start + Math.ceil(VIEW / ROW) + 8);
  const money = (r: AuditRow) => (r.amountCents == null ? '—' : formatCurrency(r.amountCents / 100, 'USD', undefined, lang));

  const loadMore = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const [c, l] = await Promise.all([
        more.calls ? fetchNetworkCalls(calls[calls.length - 1]?.created_at ?? null) : [],
        more.log ? fetchAgentActionLog({ limit: PAGE_SIZE, before: log[log.length - 1]?.created_at }) : [],
      ]);
      setExtra((x) => ({ calls: [...x.calls, ...c], log: [...x.log, ...l] }));
      setMore({ calls: c.length === PAGE_SIZE, log: l.length === PAGE_SIZE });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const download = () => exportToCsv(rows, [
    { header: t('col.time'), accessor: (r) => r.at },
    { header: t('col.agent'), accessor: (r) => r.actor },
    { header: t('col.action'), accessor: (r) => r.action },
    { header: t('col.status'), accessor: (r) => r.status },
    { header: `${t('col.value')} (USD)`, accessor: (r) => (r.amountCents == null ? '' : r.amountCents / 100) },
  ], 'agent-audit');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Heading>{t('audit.title')}</Heading><Note>{t('audit.sub')}</Note></div>
        <Button onClick={download} disabled={!rows.length}>{t('audit.export')}</Button>
      </div>
      <Panel>
        {rows.length === 0 ? <Blank>{t('empty.audit')}</Blank> : (
          <div className="overflow-x-auto" role="table" aria-label={t('audit.title')} aria-rowcount={rows.length + 1}>
            <div role="row" aria-rowindex={1} className={`${GRID} py-2 text-xs font-medium text-text-secondary`}>
              {['time', 'agent', 'action', 'status', 'value'].map((h) => <span role="columnheader" key={h}>{t(`col.${h}`)}</span>)}
            </div>
            <div role="rowgroup" tabIndex={0} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className="focus-ring min-w-[640px] overflow-y-auto" style={{ maxHeight: VIEW }}>
              <div style={{ height: rows.length * ROW, position: 'relative' }}>
                {visible.map((r, i) => (
                  <div role="row" aria-rowindex={start + i + 2} key={r.id} className={`${GRID} absolute inset-x-0 text-text-primary`} style={{ height: ROW, top: (start + i) * ROW }}>
                    <span role="cell" className="truncate">{formatDateTime(r.at, undefined, lang)}</span>
                    <span role="cell" className="truncate">{r.actor}</span>
                    <span role="cell" className="truncate" title={r.action}>{r.action}</span>
                    <span role="cell"><Chip tone={statusTone(r.status)}>{t(`state.${r.status}`, { defaultValue: r.status })}</Chip></span>
                    <span role="cell">{money(r)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span role="status" className="text-xs text-text-secondary">{failed ? t('loadError') : t('results', { count: rows.length })}</span>
          {(more.calls || more.log) && <Button size="sm" variant="secondary" loading={loading} onClick={() => void loadMore()}>{t('audit.more')}</Button>}
        </div>
      </Panel>
    </div>
  );
}
