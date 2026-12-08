import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Send } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { useToast } from '@/contexts/ToastContext';
import { formatUsd } from '@/lib/membershipRenewal';
import {
  BLOCK_LABELS, MAX_REMINDERS_PER_REQUEST, SEGMENTS, SEGMENT_LABELS, WINDOWS, campaignCsv, capSelection, isSelectable, toggle, type CampaignRow, type Segment,
} from '@/lib/renewalCampaign';
import { RenewalCampaignApiError, fetchCampaign, sendReminders } from '@/lib/renewalCampaignApi';

const selectClass = 'focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function RenewalCampaignPage() {
  const { toast } = useToast();
  const [segment, setSegment] = useState<Segment>('all');
  const [windowDays, setWindowDays] = useState<number>(60);
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchCampaign(segment, windowDays);
      setRows(r.rows);
      setTruncated(r.truncated);
      setSelected(new Set());
    } catch (e) {
      setError(e instanceof RenewalCampaignApiError && e.status === 403 ? 'You don’t have permission to view renewal outreach.' : 'Could not load renewals.');
    } finally {
      setLoading(false);
    }
  }, [segment, windowDays]);

  useEffect(() => { void load(); }, [load]);

  const selectable = useMemo(() => rows.filter(isSelectable), [rows]);
  const allSelected = selectable.length > 0 && selectable.slice(0, MAX_REMINDERS_PER_REQUEST).every((r) => selected.has(r.id));

  const onSend = async () => {
    const ids = capSelection([...selected]);
    if (ids.length === 0) return;
    setSending(true);
    try {
      const { results } = await sendReminders(ids);
      const sent = results.filter((r) => r.sent).length;
      const skipped = results.filter((r) => !r.sent);
      toast(`${sent} reminder${sent === 1 ? '' : 's'} sent${skipped.length ? `, ${skipped.length} skipped (${[...new Set(skipped.map((s) => BLOCK_LABELS[s.blocked ?? 'error'] ?? 'Skipped'))].join(', ')})` : ''}`, skipped.length && !sent ? 'error' : 'success');
      await load();
    } catch {
      toast('Could not send reminders', 'error');
    } finally {
      setSending(false);
    }
  };

  const onExport = () => {
    const blob = new Blob([campaignCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `renewal-campaign-${segment}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout activeLabel="Memberships">
      <div className="mx-auto w-full max-w-6xl">
        <Link to="/dashboard/memberships/renewals" className="focus-ring mb-4 inline-flex items-center gap-1 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft size={14} aria-hidden="true" /> Agreement renewals
        </Link>
        <h1 className="text-2xl font-bold text-text-primary">Renewal campaign list</h1>
        <p className="mt-1 text-sm text-text-secondary">Pick who to remind. Members who opted out are never selectable, and nobody is messaged twice within 72 hours.</p>

        <div className="mt-5 flex flex-wrap items-end gap-3">
          <label className="text-sm text-text-secondary">Segment<br />
            <select className={selectClass} value={segment} onChange={(e) => setSegment(e.target.value as Segment)}>
              {SEGMENTS.map((s) => <option key={s} value={s}>{SEGMENT_LABELS[s]}</option>)}
            </select>
          </label>
          <label className="text-sm text-text-secondary">Renewing within<br />
            <select className={selectClass} value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
              {WINDOWS.map((w) => <option key={w} value={w}>{w} days</option>)}
            </select>
          </label>
          <button type="button" disabled={selected.size === 0 || sending} onClick={() => void onSend()}
            className="focus-ring inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-50">
            <Send size={14} aria-hidden="true" /> {sending ? 'Sending…' : `Send reminder to ${Math.min(selected.size, MAX_REMINDERS_PER_REQUEST)}`}
          </button>
          <button type="button" disabled={rows.length === 0} onClick={onExport}
            className="focus-ring inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm text-text-primary disabled:opacity-50">
            <Download size={14} aria-hidden="true" /> Export CSV
          </button>
        </div>
        <p className="mt-2 text-xs text-text-secondary" role="status" aria-live="polite">
          {loading ? 'Loading…' : `${rows.length} renewal${rows.length === 1 ? '' : 's'}${truncated ? ' (list truncated, narrow the filters)' : ''}`}
        </p>

        {error && <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">{error}</p>}

        {!error && !loading && rows.length === 0 && <p className="mt-6 text-sm text-text-secondary">No renewals match these filters.</p>}

        {!error && rows.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[820px] text-left text-sm">
              <caption className="sr-only">Upcoming renewals</caption>
              <thead className="bg-bg-secondary text-xs text-text-secondary">
                <tr>
                  <th scope="col" className="w-10 p-3">
                    <input type="checkbox" aria-label="Select all eligible renewals" checked={allSelected} disabled={selectable.length === 0}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(capSelection(selectable.map((r) => r.id))))} />
                  </th>
                  <th scope="col" className="p-3">Customer</th>
                  <th scope="col" className="p-3">Plan</th>
                  <th scope="col" className="p-3">Renews</th>
                  <th scope="col" className="p-3">Price</th>
                  <th scope="col" className="p-3">Payment</th>
                  <th scope="col" className="p-3">Last reminder</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const up = r.amount_cents > r.previous_amount_cents;
                  return (
                    <tr key={r.id} className="border-t border-border">
                      <td className="p-3">
                        <input type="checkbox" aria-label={`Select ${r.customer_name ?? 'member'}`} disabled={!isSelectable(r)} checked={selected.has(r.id)}
                          onChange={() => setSelected((s) => toggle(s, r.id))} />
                      </td>
                      <td className="p-3"><span className="font-medium text-text-primary">{r.customer_name ?? 'Member'}</span>{!isSelectable(r) && <span className="ms-2 text-xs text-text-secondary">opted out</span>}</td>
                      <td className="p-3 text-text-secondary">{r.plan_name ?? '—'}</td>
                      <td className="p-3 text-text-secondary">{date(r.period_end)}</td>
                      <td className="p-3">
                        {formatUsd(r.amount_cents)}
                        {up && <span className="block text-xs text-warning">up from {formatUsd(r.previous_amount_cents)}{r.price_change_notice_sent_at ? ' · notice sent' : ' · no notice yet'}</span>}
                      </td>
                      <td className="p-3 text-text-secondary">{r.payment_route === 'card_on_file' ? 'Card on file' : 'Pay link'}</td>
                      <td className="p-3 text-text-secondary">{r.last_outreach_at ? date(r.last_outreach_at) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
