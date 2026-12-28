import { supabase } from '@/lib/supabase';

export interface Anomaly { equipmentId: string; metric: string; severity: 'low' | 'medium' | 'high'; text: string; at: number }
export interface EnergyMonth { m: string; kwh: number; prev: number | null }

/** Open anomalies of this account (RLS). null = could not load, which is not the same as "no alerts". */
export async function loadAnomalies(): Promise<Anomaly[] | null> {
  const { data, error } = await supabase.from('telemetry_anomalies')
    .select('equipment_id, metric, severity, explanation, last_seen_at')
    .eq('status', 'open').order('last_seen_at', { ascending: false }).limit(1000);
  if (error) return null;
  return (data ?? []).map((r) => ({
    equipmentId: String(r.equipment_id), metric: String(r.metric), severity: r.severity as Anomaly['severity'],
    text: String(r.explanation), at: Date.parse(String(r.last_seen_at)),
  }));
}

/** Last 12 recorded months for all sites of a customer, with the same month one year earlier. */
export async function loadEnergy(customerId: string | null): Promise<{ siteId: string | null; months: EnergyMonth[] | null }> {
  if (!customerId) return { siteId: null, months: [] };
  const sites = await supabase.from('customer_sites').select('id').eq('customer_id', customerId);
  if (sites.error) return { siteId: null, months: null };
  const ids = (sites.data ?? []).map((s) => String(s.id));
  const siteId = ids.length === 1 ? ids[0] : null;
  if (!ids.length) return { siteId, months: [] };
  const res = await supabase.from('home_energy_readings').select('period_start, energy_kwh')
    .in('site_id', ids).order('period_start', { ascending: false }).limit(1000);
  if (res.error) return { siteId, months: null };
  const sum = new Map<string, number>();
  for (const r of res.data ?? []) {
    const m = String(r.period_start).slice(0, 7);
    sum.set(m, (sum.get(m) ?? 0) + Number(r.energy_kwh));
  }
  const months = [...sum.keys()].sort().slice(-12).map((m) => ({
    m, kwh: sum.get(m) ?? 0, prev: sum.get(`${Number(m.slice(0, 4)) - 1}${m.slice(4)}`) ?? null,
  }));
  return { siteId, months };
}
