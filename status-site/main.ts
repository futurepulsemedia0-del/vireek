import {
  countHistory, formatUptime, parseIncidentsPage, parsePublicSummary,
  type ComponentStatus, type PublicIncident, type PublicSummary,
} from '../src/lib/publicStatus';
import { lang, t } from './i18n';

const BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const API = `${BASE}/functions/v1/status-api/v1`;
const REFRESH_MS = 60_000;
const CACHE_KEY = 'vireek-status-v1';

const OVERALL: Record<ComponentStatus, string> = {
  operational: 'allOk', degraded: 'someDegraded', outage: 'activeOutage', maintenance: 'inMaintenance',
};

// Text only ever enters the DOM through textContent, so API content cannot inject markup.
function el(tag: string, text = '', className = ''): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  node.dir = 'auto';
  if (className) node.className = className;
  return node;
}
function article(...children: HTMLElement[]) {
  const a = el('article');
  a.append(...children);
  return a;
}
function fill(id: string, items: HTMLElement[]) {
  const section = document.getElementById(id)!;
  section.hidden = items.length === 0;
  section.querySelector('div')!.replaceChildren(...items);
}
const when = (iso: string) =>
  new Date(iso).toLocaleString(`${lang}-u-ca-gregory`, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';

const incident = (i: PublicIncident) =>
  article(
    el('h3', i.title),
    el('small', `${t(i.status)}, ${when(i.startedAt)}`),
    el('p', i.summary),
    ...i.updates.map((u) => el('p', `${when(u.at)}: ${u.message}`)),
  );

function maintenance(raw: unknown): HTMLElement[] {
  const list = (raw as { scheduled_maintenance?: unknown }).scheduled_maintenance;
  if (!Array.isArray(list)) return [];
  return list.flatMap((m) =>
    m && typeof m.title === 'string' && !Number.isNaN(Date.parse(m.starts_at)) && !Number.isNaN(Date.parse(m.ends_at))
      ? [article(el('h3', m.title), el('small', `${when(m.starts_at)} – ${when(m.ends_at)}`), el('p', String(m.summary ?? '')))]
      : [],
  );
}

function render(summary: PublicSummary, past: PublicIncident[], raw: unknown, stale: boolean) {
  const h1 = document.getElementById('overall')!;
  h1.dataset.s = stale ? '' : summary.status;
  h1.textContent = t(stale ? 'unreachable' : OVERALL[summary.status]);
  document.getElementById('meta')!.textContent = stale
    ? `${t('stale')}: ${when(summary.generatedAt)}`
    : `${t('updated')} ${when(summary.generatedAt)}`;
  fill('incidents', summary.activeIncidents.map(incident));
  fill('maintenance', maintenance(raw));
  fill('components', summary.components.map((c) => {
    const row = el('div', '', 'row');
    row.append(el('h3', c.name), el('span', t(c.status), stale ? '' : c.status));
    const bars = el('div', '', 'bars');
    const n = countHistory(c.history);
    bars.setAttribute('role', 'img');
    bars.setAttribute('aria-label', `${t('operational')} ${n.operational}, ${t('degraded')} ${n.degraded}, ${t('outage')} ${n.outage}, ${t('noData')} ${n.noData}`);
    bars.append(...c.history.map((d) => {
      const bar = el('i', '', d.status);
      bar.title = `${d.date}: ${t(d.status === 'no_data' ? 'noData' : d.status)}`;
      return bar;
    }));
    const uptime = formatUptime(c.uptimePercent);
    return article(row, bars, el('small', uptime ? `${uptime} ${t('uptime')}` : t('noUptime')));
  }));
  fill('history', past.filter((i) => i.status === 'resolved').map(incident));
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), credentials: 'omit' });
  if (!res.ok) throw new Error(String(res.status));
  // The API marks a payload it served from memory after a database failure.
  if (res.headers.get('X-Status-Stale')) throw new Error('stale');
  return res.json();
}

function show(rawSummary: unknown, rawIncidents: unknown, stale: boolean): boolean {
  const summary = parsePublicSummary(rawSummary);
  const incidents = parseIncidentsPage(rawIncidents);
  if (!summary || !incidents) return false;
  render(summary, incidents, rawSummary, stale);
  return true;
}

async function load() {
  try {
    if (!BASE) throw new Error('not configured');
    const [s, i] = await Promise.all([getJson(`${API}/summary`), getJson(`${API}/incidents?days=90&limit=50`)]);
    if (!show(s, i, false)) throw new Error('bad shape');
    try { localStorage.setItem(CACHE_KEY, JSON.stringify([s, i])); } catch { /* storage blocked */ }
  } catch {
    try {
      const [s, i] = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
      if (show(s, i, true)) return;
    } catch { /* nothing cached */ }
    const h1 = document.getElementById('overall')!;
    h1.dataset.s = '';
    h1.textContent = t('unreachable');
    document.getElementById('meta')!.textContent = t('retry');
  }
}

// notice.json ships with this site, so the team can post news even when the database is down.
async function loadNotices() {
  try {
    const data = (await getJson('/notice.json')) as { notices?: { title: string; message: string; at: string }[] };
    fill('notices', (data.notices ?? []).map((n) => article(el('h3', n.title), el('small', n.at), el('p', n.message))));
  } catch { /* keep what is on screen */ }
}

const tick = () => { void load(); void loadNotices(); };
tick();
setInterval(tick, REFRESH_MS);
