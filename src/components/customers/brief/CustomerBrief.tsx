import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { useCustomerViewsT } from '@/i18n/customerViewsNamespace';
import { invoiceTotalCents } from '@/lib/giftCards';
import { Panel } from '@/components/ui/Panel';
import { Stat } from '@/components/ui/Stat';
import { CustomerTimeline } from '@/components/customers/CustomerTimeline';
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
const day = (v: string, lng: string) => new Date(v).toLocaleDateString(lng, { month: 'short', day: 'numeric', year: 'numeric' });
const none = Promise.resolve({ data: [], error: null });

export function CustomerBrief({ customerId, phone, email }: { customerId: string; phone: string | null; email: string | null }) {
  const { toast } = useToast();
  const { t, i18n } = useCustomerViewsT();
  const [data, setData] = useState<BriefData | null>(null);
  const [failed, setFailed] = useState(false);
  const [dnc, setDnc] = useState(false);

  useEffect(() => {
    let current = true;
    setDnc(false);
    const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      void supabase.from('dnc_suppressions').select('id').ilike('phone_number', `%${digits}`).limit(1)
        .then(({ data: rows }) => { if (current) setDnc(Boolean(rows?.length)); });
    }
    return () => { current = false; };
  }, [phone]);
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
      toast(t('promiseError'), 'error');
      return;
    }
    setData((d) => (d ? { ...d, promises: d.promises.filter((x) => x.id !== id) } : d));
    toast(t('promiseKept'), 'success');
  };

  const overdue = data?.promises.filter((p) => isOverdue(p)).length ?? 0;

  return (
    <div className="mb-6 space-y-4">
      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={t('paid')} value={money(data.paid)} />
          <Stat label={t('open')} value={money(data.open)} />
          <Stat label={t('openPromises')} value={String(data.promises.length)} />
        </div>
      )}

      {dnc && (
        <p role="status" className="rounded-lg bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{t('dnc')}</p>
      )}

      {overdue > 0 && (
        <p role="status" className="rounded-lg bg-warning-subtle px-4 py-3 text-sm font-medium text-warning">
          {t('overdue', { count: overdue })}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="order-2 min-w-0 lg:order-1">
          <CustomerTimeline customerId={customerId} phone={phone} email={email} />
        </div>

        <div className="order-1 min-w-0 space-y-4 lg:order-2">
          {failed ? (
            <div role="alert" className="rounded-lg border border-border bg-bg-secondary p-4 text-sm text-text-secondary">
              {t('summaryError')}{' '}
              <button type="button" onClick={() => void load()} className="focus-ring font-semibold text-accent underline">{t('retry')}</button>
            </div>
          ) : !data ? (
            <div aria-busy="true" className="h-40 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />
          ) : (
            <>
              <Panel title={t('promises')}>
                {data.promises.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('noPromises')}</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {data.promises.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm text-text-primary">{p.promise_text}</p>
                          <p className={`text-xs ${isOverdue(p) ? 'font-semibold text-danger' : 'text-text-secondary'}`}>
                            {p.due_at ? t(isOverdue(p) ? 'overdueOn' : 'dueOn', { date: day(p.due_at, i18n.language) }) : t('noDue')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy === p.id}
                          onClick={() => void fulfil(p.id)}
                          className="focus-ring flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-text-secondary hover:text-accent disabled:opacity-60"
                        >
                          <Check className="icon-sm" aria-hidden="true" /> {t('markKept')}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel title={t('sites')}>
                {data.sites.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('noExtraSites')}</p>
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
              <Panel title={t('leads')}>
                {data.leads.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('noPhoneLeads')}</p>
                ) : (
                  <ul className="space-y-2">
                    {data.leads.map((l) => (
                      <li key={l.id}>
                        <Link to={`/dashboard/leads/${l.id}`} className="focus-ring block text-sm text-text-primary hover:text-accent">
                          {l.service_interested || t('lead')}
                          <span className="block text-xs capitalize text-text-secondary">{t(l.stage, { defaultValue: l.stage })} · {day(l.created_at, i18n.language)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
