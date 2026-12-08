// Public status page data model. Pure functions: parse + validate what the status API and the public
// post-incident view return, and decide what may be shown.
//
// Honesty rules (the page must never display more certainty than the data has):
//   - An uptime percentage is shown ONLY when the API computed one (it is null until a full day was tracked).
//   - A day without tracked data is 'no_data' (grey), never "operational".
//   - Nothing here fills a gap with a default; malformed input is dropped, not repaired.
//
// Sources: supabase/functions/status-api (public_status_summary_v1 / public_status_incidents_v1) and the view
// public.status_postmortems_public (20290313000100_status_postmortems.sql).

export type ComponentStatus = 'operational' | 'degraded' | 'outage' | 'maintenance';
export type DayStatus = 'operational' | 'degraded' | 'outage' | 'no_data';
export type IncidentImpact = 'minor' | 'major';
export type IncidentState = 'investigating' | 'monitoring' | 'resolved';

export interface HistoryDay { date: string; status: DayStatus; outageMinutes: number | null }
export interface PublicComponent {
  id: string;
  name: string;
  description: string | null;
  status: ComponentStatus;
  uptimePercent: number | null;
  history: HistoryDay[];
}
export interface IncidentUpdate { status: IncidentState; message: string; at: string }
export interface PublicIncident {
  id: string;
  title: string;
  impact: IncidentImpact;
  status: IncidentState;
  componentId: string;
  summary: string;
  startedAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdate[];
}
export interface PostIncidentSummary {
  incidentId: string;
  summary: string;
  rootCause: string;
  customerImpact: string;
  followUps: string;
  publishedAt: string;
}
export interface PublicSummary {
  generatedAt: string;
  status: ComponentStatus;
  components: PublicComponent[];
  activeIncidents: PublicIncident[];
  voiceAvailability30d: number | null;
  probeSamples30d: number;
}

const COMPONENT_STATUSES: readonly string[] = ['operational', 'degraded', 'outage', 'maintenance'];
const DAY_STATUSES: readonly string[] = ['operational', 'degraded', 'outage', 'no_data'];
const INCIDENT_STATES: readonly string[] = ['investigating', 'monitoring', 'resolved'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 5000): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const pct = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null);

function parseHistory(raw: unknown): HistoryDay[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryDay[] = [];
  for (const d of raw) {
    if (!isObj(d) || typeof d.date !== 'string' || !DATE_RE.test(d.date) || typeof d.status !== 'string' || !DAY_STATUSES.includes(d.status)) continue;
    out.push({
      date: d.date,
      status: d.status as DayStatus,
      outageMinutes: typeof d.outage_minutes === 'number' && d.outage_minutes >= 0 ? d.outage_minutes : null,
    });
  }
  return out;
}

export function parseIncident(raw: unknown): PublicIncident | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id, 64);
  const title = str(raw.title, 300);
  const summary = str(raw.summary);
  const componentId = str(raw.component_id, 64);
  if (!id || !UUID_RE.test(id) || !title || summary === null || !componentId) return null;
  if (raw.impact !== 'minor' && raw.impact !== 'major') return null;
  if (typeof raw.status !== 'string' || !INCIDENT_STATES.includes(raw.status)) return null;
  if (!isIso(raw.started_at)) return null;
  const updates: IncidentUpdate[] = [];
  if (Array.isArray(raw.updates)) {
    for (const u of raw.updates) {
      if (isObj(u) && typeof u.status === 'string' && INCIDENT_STATES.includes(u.status) && typeof u.message === 'string' && isIso(u.at)) {
        updates.push({ status: u.status as IncidentState, message: u.message, at: u.at });
      }
    }
  }
  return {
    id, title, impact: raw.impact, status: raw.status as IncidentState, componentId, summary,
    startedAt: raw.started_at, resolvedAt: isIso(raw.resolved_at) ? raw.resolved_at : null, updates,
  };
}

export function parsePublicSummary(raw: unknown): PublicSummary | null {
  if (!isObj(raw) || typeof raw.status !== 'string' || !COMPONENT_STATUSES.includes(raw.status) || !Array.isArray(raw.components) || !isIso(raw.generated_at)) return null;
  const components: PublicComponent[] = [];
  for (const c of raw.components) {
    if (!isObj(c)) continue;
    const id = str(c.id, 64);
    const name = str(c.name, 200);
    if (!id || !name || typeof c.status !== 'string' || !COMPONENT_STATUSES.includes(c.status)) continue;
    components.push({
      id, name, description: str(c.description, 600), status: c.status as ComponentStatus,
      uptimePercent: pct(c.uptime_percent), history: parseHistory(c.history),
    });
  }
  const probes = isObj(raw.synthetic_probes) ? raw.synthetic_probes : {};
  return {
    generatedAt: raw.generated_at,
    status: raw.status as ComponentStatus,
    components,
    activeIncidents: (Array.isArray(raw.active_incidents) ? raw.active_incidents : []).map(parseIncident).filter((i): i is PublicIncident => i !== null),
    voiceAvailability30d: pct(probes.voice_availability_30d),
    probeSamples30d: typeof probes.samples_30d === 'number' && probes.samples_30d >= 0 ? Math.floor(probes.samples_30d) : 0,
  };
}

export function parseIncidentsPage(raw: unknown): PublicIncident[] | null {
  if (!isObj(raw) || !Array.isArray(raw.incidents)) return null;
  return raw.incidents.map(parseIncident).filter((i): i is PublicIncident => i !== null);
}

export function parsePostmortems(raw: unknown): PostIncidentSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: PostIncidentSummary[] = [];
  for (const r of raw) {
    if (!isObj(r)) continue;
    const incidentId = str(r.incident_id, 64);
    const summary = str(r.summary, 1500);
    if (!incidentId || !UUID_RE.test(incidentId) || !summary || !isIso(r.published_at)) continue;
    out.push({
      incidentId, summary,
      rootCause: str(r.root_cause, 2000) ?? '',
      customerImpact: str(r.customer_impact, 1500) ?? '',
      followUps: str(r.follow_ups, 2000) ?? '',
      publishedAt: r.published_at,
    });
  }
  return out;
}

/** "99.982%" for a computed value, null when the API did not compute one. NEVER rounds up to 100. */
export function formatUptime(p: number | null): string | null {
  if (p === null || !Number.isFinite(p) || p < 0 || p > 100) return null;
  const floored = Math.floor(p * 1000) / 1000;
  return `${floored.toFixed(floored >= 99.995 && floored < 100 ? 3 : 2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')}%`;
}

export interface HistoryCounts { operational: number; degraded: number; outage: number; noData: number; trackedDays: number }
export function countHistory(history: HistoryDay[]): HistoryCounts {
  const c: HistoryCounts = { operational: 0, degraded: 0, outage: 0, noData: 0, trackedDays: 0 };
  for (const d of history) {
    if (d.status === 'no_data') c.noData += 1;
    else { c[d.status] += 1; c.trackedDays += 1; }
  }
  return c;
}

export interface IncidentWithSummary extends PublicIncident { postIncident: PostIncidentSummary | null }
/** Newest first. A post-incident summary is attached only to an incident that is resolved. */
export function attachPostIncident(incidents: PublicIncident[], summaries: PostIncidentSummary[]): IncidentWithSummary[] {
  const byId = new Map(summaries.map((s) => [s.incidentId, s]));
  return [...incidents]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .map((i) => ({ ...i, postIncident: i.status === 'resolved' ? byId.get(i.id) ?? null : null }));
}

export function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function formatDuration(startIso: string, endIso: string | null): string | null {
  if (!endIso) return null;
  const mins = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000);
  if (!Number.isFinite(mins) || mins < 0) return null;
  if (mins < 1) return 'under a minute';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
