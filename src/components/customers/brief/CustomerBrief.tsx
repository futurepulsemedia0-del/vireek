import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { invoiceTotalCents } from '@/lib/giftCards';
import { Panel } from '@/components/ui/Panel';
import { Stat } from '@/components/ui/Stat';
import { invoiceSums, isOverdue, sortPromises, type PromiseRow } from './briefModel';

interface LeadRow { id: string; service_interested: string | null; stage: string; created_at: string }
interface SiteRow { id: string; name: string; address: string | null; city: string | null }
interface BriefData {
  promises: PromiseRow[];
  leads: LeadRow[];
  sites: SiteRow[];
  paid: number;
  open: number;
}

const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const day = (v: string) => new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const none = Promise.resolve({ data: [], error: null });

export function CustomerBrief({ customerId, phone }: { customerId: string; phone: string | null }) {
  const { toast } = useToast();
  const [data, setData] = useState<BriefData | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const [p, l, s, i] = await Promise.all([
      phone ? supabase.from('promises').select('id, promise_text, due_at, status').eq('customer_phone', phone).eq('status', 'pending') : none,
      phone ? supabase.from('leads').select('id, service_interested, stage, created_at').eq('phone', phone).order('created_at', { ascending: false }).limit(5) : none,
      supabase.from('customer_sites').select('id, name, address, city').eq('customer_id', customerId),
      phone ? supabase.from('invoices').select('status, line_items, tax_percent').eq('customer_phone', phone) : none,
    ]);
    if (p.error || l.error || s.error || i.error) {
      setFailed(true);
      return;
    }
    const sums = invoiceSums(
      ((i.data ?? []) as (Parameters<typeof invoiceTotalCents>[0] & { status: string })[]).map((r) => ({
        status: r.status,
        cents: invoiceTotalCents(r),
      })),
    );
    setData({
      promises: sortPromises((p.data ?? []) as PromiseRow[]),
      leads: (l.data ?? []) as LeadRow[],
      sites: (s.data ?? []) as SiteRow[],
      ...sums,
    });
  }, [customerId, phone]);

  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const fulfil = async (id: string) => {
    setBusy(id);
    const { error } = await supabase
      .from('promises')
      .update({ status: 'fulfilled', resolved_at: new Date().toISOString() })
      .eq('id', id);
    setBusy(null);
    if (error) {
      toast('Could not update the promise', 'error');
      return;
    }
    setData((d) => (d ? { ...d, promises: d.promises.filter((x) => x.id !== id) } : d));
    toast('Promise marked as kept', 'success');
  };

  if (failed) {
    return (
      <div role="alert" className="mb-6 rounded-lg border border-border bg-bg-secondary p-4 text-sm text-text-secondary">
        Could not load the customer summary.{' '}
        <button type="button" onClick={() => void load()} className="focus-ring font-semibold text-accent underline">Try again</button>
      </div>
    );
  }
  if (!data) return <div aria-busy="true" className="mb-6 h-40 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />;

  return (
    <div className="mb-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Paid invoices" value={money(data.paid)} />
        <Stat label="Open invoices" value={money(data.open)} />
        <Stat label="Open promises" value={String(data.promises.length)} />
      </div>

      <Panel title="Promises and follow-ups">
        {data.promises.length === 0 ? (
          <p className="text-sm text-text-secondary">Nothing is waiting on your team.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.promises.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm text-text-primary">{p.promise_text}</p>
                  <p className={`text-xs ${isOverdue(p) ? 'font-semibold text-red-600 dark:text-red-400' : 'text-text-secondary'}`}>
                    {p.due_at ? `${isOverdue(p) ? 'Overdue' : 'Due'} ${day(p.due_at)}` : 'No due date'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy === p.id}
                  onClick={() => void fulfil(p.id)}
                  className="focus-ring flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-text-secondary hover:text-accent disabled:opacity-60"
                >
                  <Check size={13} aria-hidden="true" /> Mark kept
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sites">
          {data.sites.length === 0 ? (
            <p className="text-sm text-text-secondary">No extra sites saved.</p>
          ) : (
            <ul className="space-y-2">
              {data.sites.map((s) => (
                <li key={s.id} className="text-sm text-text-primary">
                  {s.name}
                  <span className="block text-xs text-text-secondary">{[s.address, s.city].filter(Boolean).join(', ')}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Leads">
          {data.leads.length === 0 ? (
            <p className="text-sm text-text-secondary">No leads for this phone number.</p>
          ) : (
            <ul className="space-y-2">
              {data.leads.map((l) => (
                <li key={l.id}>
                  <Link to={`/dashboard/leads/${l.id}`} className="focus-ring block text-sm text-text-primary hover:text-accent">
                    {l.service_interested || 'Lead'}
                    <span className="block text-xs capitalize text-text-secondary">{l.stage} · {day(l.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
