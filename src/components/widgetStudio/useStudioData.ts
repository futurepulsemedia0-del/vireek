import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { loadBookingSettings, loadUpcomingBusy, type LoadedBookingSettings } from '@/lib/bookingSettings';
import type { BusyInterval } from '@/lib/bookingPolicy';
import { fetchChatWidget, fetchWidgetActivity, type WidgetActivity } from '@/lib/chatWidgetApi';
import type { ChatWidgetRow } from '@/lib/chatWidget';
import { fetchPreviewData, fetchWidgetStats, fetchWidgets, type WidgetMap } from '@/lib/websiteWidgetsApi';
import { buildDefaults, type DailyStatRow } from '@/lib/websiteWidgets';
import { loadFeedPreview, loadGoogleBookingSettings, type FeedPreview, type GoogleBookingSettings } from '@/lib/googleBooking';
import { getBadgeState, type BadgeState } from '@/lib/trustBadge/api';
import type { ServiceArea } from '@/lib/serviceAreas';
import type { HistoryRow } from '@/lib/widgetStudio';

export const STATS_DAYS = 30;
export const HISTORY_LIMIT = 500;

export interface Loadable<T> { loading: boolean; error: boolean; data: T | null; reload: () => void }

/** One independent loader per source, so a failing source never blanks the whole studio. */
function useLoad<T>(key: string | null, enabled: boolean, fn: (ownerId: string) => Promise<T>): Loadable<T> {
  const [state, setState] = useState<{ key: string | null; loading: boolean; error: boolean; data: T | null }>({ key: null, loading: true, error: false, data: null });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!key || !enabled) return;
    let cancelled = false;
    // Keep the old data only while reloading the same account.
    setState((s) => ({ key, loading: true, error: false, data: s.key === key ? s.data : null }));
    fnRef.current(key).then(
      (data) => !cancelled && setState({ key, loading: false, error: false, data }),
      () => !cancelled && setState({ key, loading: false, error: true, data: null }),
    );
    return () => { cancelled = true; };
  }, [key, enabled, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const current = state.key === key;
  return { loading: !current || state.loading, error: current && state.error, data: current ? state.data : null, reload };
}

export interface ReviewSummary { businessName: string; count: number; average: number }
export interface LeadSummary { total: number; recent: { id: string; name: string | null; service_interested: string | null; created_at: string }[] }

export function useStudioData(ownerId: string | null, visited: ReadonlySet<string>) {
  const need = (...tabs: string[]) => tabs.some((t) => visited.has(t));
  const booking = useLoad<LoadedBookingSettings>(ownerId, true, loadBookingSettings);
  const widgets = useLoad<WidgetMap>(ownerId, true, fetchWidgets);
  const chat = useLoad<ChatWidgetRow | null>(ownerId, true, fetchChatWidget);
  const reviews = useLoad<ReviewSummary>(ownerId, need('install', 'trust'), async () => {
    const d = await fetchPreviewData('reviews', buildDefaults('reviews').options);
    return {
      businessName: typeof d.business_name === 'string' ? d.business_name : '',
      count: Number(d.count) || 0,
      average: Number(d.average) || 0,
    };
  });
  const activity = useLoad<WidgetActivity>(ownerId, need('chat'), fetchWidgetActivity);
  const busy = useLoad<BusyInterval[]>(ownerId, need('rules', 'flow'), (id) =>
    loadUpcomingBusy(id, booking.data?.settings.windowDays ?? 365));
  const areas = useLoad<ServiceArea[]>(ownerId, need('flow'), async (id) => {
    const { data, error } = await supabase.from('service_areas').select('*').eq('user_id', id);
    if (error) throw error;
    return (data ?? []) as ServiceArea[];
  });
  const google = useLoad<{ settings: GoogleBookingSettings; preview: FeedPreview }>(ownerId, need('google'), async () => {
    const [settings, preview] = await Promise.all([loadGoogleBookingSettings(), loadFeedPreview()]);
    return { settings, preview };
  });
  const badge = useLoad<BadgeState>(ownerId, need('trust'), () => getBadgeState());
  const stats = useLoad<DailyStatRow[]>(ownerId, need('stats'), (id) => fetchWidgetStats(id, STATS_DAYS));
  const history = useLoad<HistoryRow[]>(ownerId, need('stats'), async (id) => {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, customer_name, service_type, scheduled_datetime, job_status, booking_channel')
      .eq('user_id', id)
      .not('booking_channel', 'is', null)
      .is('deleted_at', null)
      .order('scheduled_datetime', { ascending: false })
      .limit(HISTORY_LIMIT);
    if (error) throw error;
    return (data ?? []) as HistoryRow[];
  });
  const leads = useLoad<LeadSummary>(ownerId, need('leads'), async (id) => {
    const { data, count, error } = await supabase
      .from('leads')
      .select('id, name, service_interested, created_at', { count: 'exact' })
      .eq('user_id', id)
      .eq('source', 'website_quote_widget')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(5);
    if (error) throw error;
    return { total: count ?? 0, recent: (data ?? []) as LeadSummary['recent'] };
  });
  return { booking, widgets, chat, reviews, activity, busy, areas, google, badge, stats, history, leads };
}
export type StudioData = ReturnType<typeof useStudioData>;
