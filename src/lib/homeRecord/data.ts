import { loadAnomalies, loadEnergy, type EnergyMonth } from './sensors';
import { energyScore, findConflicts, safetyScore } from './score';
import { supabase } from '@/lib/supabase';

type Row = Record<string, unknown>;
export interface HomeRecordData {
  sub: string; title: string; plain: string;
  equip: { name: string; raw: string; sys: 'hvac' | 'water' | 'power'; y: number; life: number; lo: number | null; hi: number | null; last: string | null; warr: number | null; interval: number }[];
  ev: { d: number; k: 'job' | 'inspection'; e: string }[];
  sites: { id: string; name: string; loc: string; score: number; urgent: number; built: number | null }[];
  alerts: { name: string; metric: string; level: 'low' | 'medium' | 'high'; text: string; at: number }[] | null;
  energy: EnergyMonth[] | null;
  siteId: string | null;
  safety?: number | null;
  energyScore?: number | null;
  conflicts?: { name: string; metric: string }[];
}
export const EMPTY_DATA: HomeRecordData = { sub: '', title: '—', plain: '', equip: [], ev: [], sites: [], alerts: [], energy: [], siteId: null };

// [VERIFY] Typical life (years) and replacement cost (USD) taken from the approved design; review for your market.
const TYPICAL: [RegExp, number, number, number, 'hvac' | 'water' | 'power'][] = [
  [/furnace/i, 18, 5400, 7800, 'hvac'],
  [/\bac\b|a\/c|condenser|air ?cond|heat ?pump/i, 15, 6200, 8400, 'hvac'],
  [/water ?heater/i, 12, 1500, 2300, 'water'],
  [/panel/i, 40, 2800, 4200, 'power'],
  [/thermostat/i, 10, 220, 380, 'hvac'],
  [/sump/i, 10, 600, 1000, 'water'],
];

// The engine renders with innerHTML, so database strings are escaped here.
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const year = (v: unknown) => (v ? new Date(String(v)).getFullYear() : null);

function toEquipment(r: Row): HomeRecordData['equip'][number] {
  const type = String(r.equipment_type ?? 'Equipment');
  const t = TYPICAL.find(([re]) => re.test(type));
  return {
    name: esc([type, r.make].filter(Boolean).join(' · ')),
    raw: type,
    sys: t ? t[4] : /water|plumb|pump|drain/i.test(type) ? 'water' : /electric|breaker|generator/i.test(type) ? 'power' : 'hvac',
    y: year(r.install_date ?? r.created_at) ?? new Date().getFullYear(),
    life: Number(r.expected_lifespan_years) || (t ? t[1] : 15),
    lo: t ? t[2] : null,
    hi: t ? t[3] : null,
    last: r.last_service_date ? String(r.last_service_date) : null,
    warr: year(r.warranty_expires_at),
    interval: Number(r.service_interval_months) || 12,
  };
}

/** Health from equipment age only, using the same 40/20 weighting as the page model. */
function siteScore(rows: Row[]): number {
  const eq = rows.map(toEquipment);
  const now = new Date().getFullYear();
  const life = eq.reduce((s, e) => s + Math.min(1, Math.max(0, (e.y + e.life - now) / e.life)), 0) / eq.length;
  const maint = eq.filter((e) => e.last && Date.now() - Date.parse(e.last) < 400 * 86_400_000).length / eq.length;
  return Math.round((life * 0.4 + maint * 0.2) / 0.6 * 100);
}

export async function loadHomeRecord(customerId: string | null, fa: boolean): Promise<HomeRecordData> {
  const [customers, equipment] = await Promise.all([
    supabase.from('customers').select('*').limit(1000),
    supabase.from('equipment').select('*').limit(1000),
  ]);
  const error = customers.error ?? equipment.error;
  if (error) throw error;

  const byCustomer = new Map<string, Row[]>();
  for (const e of (equipment.data ?? []) as Row[]) {
    const key = String(e.customer_id);
    byCustomer.set(key, [...(byCustomer.get(key) ?? []), e]);
  }
  const all = (customers.data ?? []) as Row[];
  const withGear = all.filter((c) => byCustomer.has(String(c.id)));
  const current = all.find((c) => String(c.id) === customerId) ?? withGear[0];

  let jobs: Row[] = [];
  if (current) {
    const res = await supabase.from('jobs').select('*').eq('customer_id', String(current.id))
      .order('scheduled_datetime', { ascending: false });
    if (res.error) throw res.error;
    jobs = (res.data ?? []) as Row[];
  }

  const equip = current ? (byCustomer.get(String(current.id)) ?? []).map(toEquipment) : [];
  const [anomalies, energy] = await Promise.all([loadAnomalies(), loadEnergy(current ? String(current.id) : null)]);
  const gear = new Map(((equipment.data ?? []) as Row[]).map((e) => [String(e.id), e]));
  const ownerOf = (id: string) => String(gear.get(id)?.customer_id);
  const live = await supabase.from('telemetry_points').select('equipment_id').eq('status', 'active')
    .gte('last_ts', new Date(Date.now() - 7 * 864e5).toISOString()).not('equipment_id', 'is', null).limit(1000);
  const monitored = ((live.data ?? []) as Row[]).some((p) => ownerOf(String(p.equipment_id)) === String(current?.id));
  const mine = anomalies && anomalies.filter((a) => ownerOf(a.equipmentId) === String(current?.id));
  const plain = current ? String(current.address ?? current.name ?? '') : '';
  return {
    sub: esc(plain),
    plain,
    title: current
      ? esc(`${current.name ?? current.address ?? ''} · ${equip.length} ${fa ? 'سیستم' : 'systems'} · ${jobs.length} ${fa ? 'رویداد' : 'events'}`)
      : '—',
    alerts: anomalies && anomalies.filter((a) => ownerOf(a.equipmentId) === String(current?.id)).map((a) => ({
      name: esc(gear.get(a.equipmentId)?.equipment_type), metric: esc(a.metric), level: a.severity, text: esc(a.text), at: a.at,
    })),
    safety: safetyScore(monitored, mine),
    energyScore: energyScore(energy.months),
    conflicts: findConflicts(mine ?? []).map((a) => ({ name: esc(gear.get(a.equipmentId)?.equipment_type), metric: esc(a.metric) })),
    energy: energy.months,
    siteId: energy.siteId,
    equip,
    ev: jobs.filter((j) => j.scheduled_datetime && j.job_status !== 'cancelled').map((j) => ({
      d: Date.parse(String(j.scheduled_datetime)),
      k: /inspect/i.test(String(j.service_type)) ? 'inspection' : 'job',
      e: esc(j.service_type ?? '—'),
    })),
    sites: withGear.map((c) => ({
      id: esc(c.id),
      name: esc(c.name ?? c.address ?? '—'),
      loc: esc(c.city ?? '—'),
      score: siteScore(byCustomer.get(String(c.id)) ?? []),
      urgent: (anomalies ?? []).filter((a) => a.severity === 'high' && ownerOf(a.equipmentId) === String(c.id)).length,
      built: null,
    })),
  };
}
