import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, type Call, type Job, type Lead, type BusinessProfile } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeSubscription } from '@/lib/realtime';
import { fetchLiveCalls, type LiveCallRow } from '@/lib/liveCalls';
import { buildRows, buildDays, REVIEWED_TAG, DAYS, type CallRow, type DayStat } from '@/lib/overview/model';

export const OV_ROW_CAP = 3000;
const SINCE_DAYS = DAYS + 1;
type JobLite = Pick<Job, 'id' | 'call_id' | 'invoice_amount' | 'service_type'>;
type LeadLite = Pick<Lead, 'id' | 'call_id' | 'quote_amount' | 'service_interested'>;
export type LoadIssue = 'calls' | 'value' | 'business';

/** Only what the page renders. Transcripts are large, so they are fetched separately and never block the first paint. */
const CALL_COLUMNS =
  'id,user_id,call_datetime,duration_seconds,caller_name,caller_phone,summary,intent,status,tags,recording_url,is_emergency,booking_outcome,escalated_at,escalated_to,is_voicemail';
const TRANSCRIPT_CAP = 100;

/** Last good result per signed-in user (memory only), so returning to Overview paints instantly and refreshes behind. */
const cache = new Map<string, { calls: Call[]; jobs: JobLite[]; leads: LeadLite[]; business: BusinessProfile | null }>();

export interface OverviewData {
  loading: boolean;
  issues: LoadIssue[];
  capped: boolean;
  rows: CallRow[];
  days: DayStat[];
  business: BusinessProfile | null;
  avgJob: number;
  now: Date;
  updatedAt: Date | null;
  live: LiveCallRow | null;
  retry: () => Promise<void>;
  setReviewed: (ids: string[], on: boolean) => Promise<boolean>;
  setStatus: (id: string, status: Call['status']) => Promise<boolean>;
  newestId: string | null;
}

/** Loads the last 60 days of calls (plus linked job / lead values), keeps them live, and exposes the two write actions the page needs. */
export function useOverviewData({ transcripts = true, live: withLive = true }: { transcripts?: boolean; live?: boolean } = {}): OverviewData {
  const { user, profile, isOwner, teamMember } = useAuth();
  const accountOwnerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const userId = user?.id ?? null;
  const [seed] = useState(() => (userId ? cache.get(userId) : undefined));
  const [calls, setCalls] = useState<Call[]>(seed?.calls ?? []);
  const [jobs, setJobs] = useState<JobLite[]>(seed?.jobs ?? []);
  const [leads, setLeads] = useState<LeadLite[]>(seed?.leads ?? []);
  const [business, setBusiness] = useState<BusinessProfile | null>(seed?.business ?? null);
  const [loading, setLoading] = useState(!seed);
  const [issues, setIssues] = useState<LoadIssue[]>([]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [live, setLive] = useState<LiveCallRow | null>(null);
  const [newestId, setNewestId] = useState<string | null>(null);
  const alive = useRef(true);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (flash.current) clearTimeout(flash.current); }; }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const since = new Date(Date.now() - SINCE_DAYS * 86_400_000).toISOString();
    const [c, j, l, b] = await Promise.all([
      supabase.from('calls').select(CALL_COLUMNS).gte('call_datetime', since).order('call_datetime', { ascending: false }).limit(OV_ROW_CAP),
      supabase.from('jobs').select('id,call_id,invoice_amount,service_type').not('call_id', 'is', null).gte('created_at', since).limit(OV_ROW_CAP),
      supabase.from('leads').select('id,call_id,quote_amount,service_interested').not('call_id', 'is', null).gte('created_at', since).limit(OV_ROW_CAP),
      supabase.from('business_profile').select('*').maybeSingle(),
    ]);
    if (!alive.current) return;
    const next: LoadIssue[] = [];
    if (c.error) next.push('calls');
    else {
      setCalls((prev) => {
        const known = new Map(prev.map((x) => [x.id, x.transcript]));
        return ((c.data ?? []) as unknown as Call[]).map((x) => ({ ...x, transcript: known.get(x.id) ?? null }));
      });
    }
    if (j.error || l.error) next.push('value');
    if (!j.error) setJobs((j.data ?? []) as JobLite[]);
    if (!l.error) setLeads((l.data ?? []) as LeadLite[]);
    if (b.error) next.push('business'); else setBusiness((b.data ?? null) as BusinessProfile | null);
    setIssues(next); setNow(new Date()); setUpdatedAt(new Date()); setLoading(false);

    if (!transcripts || c.error) return;
    const t = await supabase.from('calls').select('id,transcript').gte('call_datetime', since).order('call_datetime', { ascending: false }).limit(TRANSCRIPT_CAP);
    if (!alive.current || t.error) return;
    const byId = new Map((t.data ?? []).map((x) => [x.id as string, x.transcript as string | null]));
    setCalls((prev) => prev.map((x) => (byId.has(x.id) ? { ...x, transcript: byId.get(x.id) ?? null } : x)));
  }, [userId, transcripts]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (userId && !loading && !issues.length) cache.set(userId, { calls, jobs, leads, business });
  }, [userId, loading, issues, calls, jobs, leads, business]);

  const retry = useCallback(async () => { setLoading(true); setIssues([]); await load(); }, [load]);

  useRealtimeSubscription<Call>({
    channelName: `overview-v2-calls-${accountOwnerId ?? 'anon'}`,
    table: 'calls',
    event: '*',
    filter: accountOwnerId ? `user_id=eq.${accountOwnerId}` : undefined,
    enabled: !!accountOwnerId,
    onChange: (payload) => {
      if (payload.eventType === 'DELETE') {
        const id = (payload.old as Partial<Call> | undefined)?.id;
        setCalls((p) => p.filter((x) => x.id !== id));
        return;
      }
      const row = payload.new as Call;
      setCalls((p) => (p.some((x) => x.id === row.id) ? p.map((x) => (x.id === row.id ? row : x)) : [row, ...p].slice(0, OV_ROW_CAP)));
      setNow(new Date()); setUpdatedAt(new Date());
      if (payload.eventType === 'INSERT') {
        setNewestId(row.id);
        if (flash.current) clearTimeout(flash.current);
        flash.current = setTimeout(() => setNewestId(null), 2500);
      }
    },
  });

  // Live call bar: poll while the tab is visible.
  useEffect(() => {
    if (!userId || !withLive) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const rows = await fetchLiveCalls();
        if (stop) return;
        const active = rows.filter((r) => r.status !== 'ended');
        setLive(active.find((r) => r.is_emergency) ?? active[0] ?? null);
      } catch { if (!stop) setLive(null); }
    };
    void tick();
    const id = setInterval(tick, 10_000);
    return () => { stop = true; clearInterval(id); };
  }, [userId, withLive]);

  // Keep "today" and the hourly chart honest across midnight and long-open tabs.
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id); }, []);

  const hours = business?.business_hours ?? null;
  const avgJob = Math.max(0, Number(business?.avg_job_value) || 0);
  const rows = useMemo(() => buildRows(calls, jobs, leads, hours, now), [calls, jobs, leads, hours, now]);
  const days = useMemo(() => buildDays(rows, avgJob), [rows, avgJob]);

  const setReviewed = useCallback(async (ids: string[], on: boolean) => {
    const byId = new Map(calls.map((c) => [c.id, c]));
    const patches = ids.map((id) => {
      const tags = Array.isArray(byId.get(id)?.tags) ? (byId.get(id)!.tags as string[]) : [];
      return { id, tags: on ? Array.from(new Set([...tags, REVIEWED_TAG])) : tags.filter((t) => t !== REVIEWED_TAG) };
    });
    const results = await Promise.all(patches.map((p) => supabase.from('calls').update({ tags: p.tags }).eq('id', p.id)));
    const okIds = new Set(patches.filter((_, i) => !results[i].error).map((p) => p.id));
    if (okIds.size) setCalls((prev) => prev.map((c) => (okIds.has(c.id) ? { ...c, tags: patches.find((p) => p.id === c.id)!.tags } : c)));
    return okIds.size === ids.length;
  }, [calls]);

  const setStatus = useCallback(async (id: string, status: Call['status']) => {
    const { error } = await supabase.from('calls').update({ status }).eq('id', id);
    if (error) return false;
    setCalls((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
    return true;
  }, []);

  return { loading, issues, capped: calls.length >= OV_ROW_CAP, rows, days, business, avgJob, now, updatedAt, live, retry, setReviewed, setStatus, newestId };
}
