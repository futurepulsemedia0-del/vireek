import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useCustomerViewsT } from '@/i18n/customerViewsNamespace';
import { Panel } from '@/components/ui/Panel';

interface Site {
  id: string; name: string; address: string | null; city: string | null; state: string | null;
  access_notes: string | null; site_contact_name: string | null; site_contact_phone: string | null; is_primary: boolean;
}
interface SiteJob { id: string; site_id: string | null; service_type: string | null; job_status: string | null; scheduled_datetime: string | null }
interface Unit { id: string; equipment_type: string; make: string | null; model: string | null; install_job_id: string | null; warranty_expires_at: string | null }

const day = (v: string, lng: string) => new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString(lng, { month: 'short', day: 'numeric', year: 'numeric' });

export function SitePassport({ customerId }: { customerId: string }) {
  const { t, i18n } = useCustomerViewsT();
  const [data, setData] = useState<{ sites: Site[]; jobs: SiteJob[]; units: Unit[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    setFailed(false);
    const [s, j, e] = await Promise.all([
      supabase.from('customer_sites').select('id, name, address, city, state, access_notes, site_contact_name, site_contact_phone, is_primary').eq('customer_id', customerId).order('is_primary', { ascending: false }).order('name'),
      supabase.from('jobs').select('id, site_id, service_type, job_status, scheduled_datetime').eq('customer_id', customerId).order('scheduled_datetime', { ascending: false }),
      supabase.from('equipment').select('id, equipment_type, make, model, install_job_id, warranty_expires_at').eq('customer_id', customerId).eq('status', 'active'),
    ]);
    if (!isCurrent()) return;
    if (s.error || j.error || e.error) { setFailed(true); return; }
    setData({ sites: (s.data ?? []) as Site[], jobs: (j.data ?? []) as SiteJob[], units: (e.data ?? []) as Unit[] });
  }, [customerId]);

  useEffect(() => {
    let current = true;
    setData(null);
    setPicked(null);
    void load(() => current);
    return () => { current = false; };
  }, [load]);

  if (failed) {
    return (
      <div role="alert" className="mb-6 rounded-lg border border-border bg-bg-secondary p-4 text-sm text-text-secondary">
        {t('loadSites')}{' '}
        <button type="button" onClick={() => void load()} className="focus-ring font-semibold text-accent underline">{t('retry')}</button>
      </div>
    );
  }
  if (!data) return <div aria-busy="true" className="mb-6 h-40 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />;

  const site = data.sites.find((x) => x.id === picked) ?? data.sites[0];
  if (!site) return <p className="mb-6 text-sm text-text-secondary">{t('noSites')}</p>;

  const jobs = data.jobs.filter((x) => x.site_id === site.id);
  const jobIds = new Set(jobs.map((x) => x.id));
  const units = data.units.filter((x) => x.install_job_id && jobIds.has(x.install_job_id));

  return (
    <div className="mb-6 grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <ul aria-label={t('sites')} className="max-h-60 space-y-2 overflow-auto lg:max-h-[520px]">
        {data.sites.map((x) => (
          <li key={x.id}>
            <button type="button" aria-current={x.id === site.id} onClick={() => setPicked(x.id)}
              className={`focus-ring min-h-11 w-full rounded-lg border bg-bg-secondary p-3 text-start ${x.id === site.id ? 'border-accent' : 'border-border hover:border-accent/50'}`}>
              <span className="block text-sm font-medium text-text-primary">{x.name}</span>
              <span className="block text-xs text-text-secondary">{[x.address, x.city].filter(Boolean).join(', ')}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 space-y-4">
        <Panel title={site.name}>
          <p className="text-sm text-text-primary">{[site.address, site.city, site.state].filter(Boolean).join(', ') || t('noAddress')}</p>
          {(site.site_contact_name || site.site_contact_phone) && (
            <p className="mt-1 text-sm text-text-secondary">{t('contact')}: {[site.site_contact_name, site.site_contact_phone].filter(Boolean).join(' · ')}</p>
          )}
          {site.access_notes && <p className="mt-2 rounded-lg bg-warning-subtle p-3 text-sm text-warning">{site.access_notes}</p>}
        </Panel>
        <Panel title={t('equipment')}>
          {units.length === 0 ? <p className="text-sm text-text-secondary">{t('noEquipment')}</p> : (
            <ul className="divide-y divide-border">
              {units.map((u) => (
                <li key={u.id} className="py-2 text-sm text-text-primary">
                  {[u.make, u.model, u.equipment_type].filter(Boolean).join(' ')}
                  {u.warranty_expires_at && <span className="block text-xs text-text-secondary">{t('warranty', { date: day(u.warranty_expires_at, i18n.language) })}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t('history')}>
          {jobs.length === 0 ? <p className="text-sm text-text-secondary">{t('noJobs')}</p> : (
            <ul className="divide-y divide-border">
              {jobs.map((x) => (
                <li key={x.id} className="flex justify-between gap-3 py-2 text-sm text-text-primary">
                  <span className="min-w-0">{x.service_type || t('job')}<span className="block text-xs capitalize text-text-secondary">{x.job_status?.replace(/_/g, ' ')}</span></span>
                  <span className="shrink-0 text-xs text-text-secondary">{x.scheduled_datetime ? day(x.scheduled_datetime, i18n.language) : t('unscheduled')}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
