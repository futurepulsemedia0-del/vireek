import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  parseIncidentsPage, parsePostmortems, parsePublicSummary,
  type PostIncidentSummary, type PublicIncident, type PublicSummary,
} from '@/lib/publicStatus';

// Reads the public status API (supabase/functions/status-api) and the published post-incident summaries.
// Nothing is invented: until a successful, valid response arrives `summary` stays null and the page keeps its
// existing fallback. A later failed refresh keeps the last good data (it is real, just briefly stale).

const REFRESH_MS = 60_000;
const TIMEOUT_MS = 10_000;

export interface PublicStatusState {
  loading: boolean;
  error: string | null;
  summary: PublicSummary | null;
  incidents: PublicIncident[];
  postmortems: PostIncidentSummary[];
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Status API returned ${res.status}`);
  return res.json();
}

export function usePublicStatus(): PublicStatusState {
  const [state, setState] = useState<PublicStatusState>({ loading: true, error: null, summary: null, incidents: [], postmortems: [] });

  useEffect(() => {
    const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (!base) {
      setState((s) => ({ ...s, loading: false }));
      return;
    }
    let cancelled = false;

    async function load() {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const root = `${base}/functions/v1/status-api/v1`;
        const [rawSummary, rawIncidents] = await Promise.all([
          getJson(`${root}/summary`, controller.signal),
          getJson(`${root}/incidents?days=90&limit=50`, controller.signal),
        ]);
        const summary = parsePublicSummary(rawSummary);
        const incidents = parseIncidentsPage(rawIncidents);
        if (!summary || !incidents) throw new Error('Status API returned an unexpected shape');

        // Post-incident summaries are optional extras: their failure must not hide the status itself.
        let postmortems: PostIncidentSummary[] = [];
        try {
          const { data } = await supabase
            .from('status_postmortems_public')
            .select('incident_id, summary, root_cause, customer_impact, follow_ups, published_at')
            .order('published_at', { ascending: false })
            .limit(100);
          postmortems = parsePostmortems(data);
        } catch {
          postmortems = [];
        }
        if (!cancelled) setState({ loading: false, error: null, summary, incidents, postmortems });
      } catch (err) {
        if (!cancelled) {
          setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : 'Failed to load status' }));
        }
      } finally {
        clearTimeout(timer);
      }
    }

    void load();
    const id = window.setInterval(() => void load(), REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  return state;
}
