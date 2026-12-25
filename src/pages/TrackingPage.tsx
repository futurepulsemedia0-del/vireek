import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { fetchJobTracking, type JobTracking } from '@/lib/liveTracking';
import { OnMyWayView } from '@/components/tracking/OnMyWayView';
import { HomeownerPwaCard } from '@/components/tracking/HomeownerPwaCard';

const POLL_MS = 20000;

export function TrackingPage() {
  const { token } = useParams<{ token: string }>();
  const [tracking, setTracking] = useState<JobTracking | null | undefined>(undefined);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    // A failed poll must never wipe out data we already showed — keep the last good snapshot.
    const load = async (force = false) => {
      if (!force && document.hidden) return;
      const data = await fetchJobTracking(token);
      if (!cancelled) setTracking((prev) => data ?? prev ?? null);
    };

    void load(true);
    const poll = setInterval(() => void load(), POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col bg-bg-primary">
      <Header />
      <main className="flex-1 px-4 py-12">
        <div className="mx-auto w-full max-w-lg">
          {tracking === undefined && (
            <p className="py-20 text-center text-sm text-text-secondary">Loading…</p>
          )}

          {tracking === null && (
            <div className="rounded-2xl border border-border bg-bg-secondary p-8 text-center shadow-card dark:shadow-card-dark">
              <AlertCircle size={28} className="mx-auto mb-3 text-text-secondary" />
              <h1 className="text-lg font-semibold text-text-primary">Tracking not available</h1>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                This link isn't valid, or live tracking isn't turned on for this business yet.
                Please call the business directly for an update.
              </p>
            </div>
          )}

          {tracking && token && <OnMyWayView tracking={tracking} token={token} />}

          {tracking && token && <HomeownerPwaCard token={token} jobStatus={tracking.job_status} />}
        </div>
      </main>
      <Footer />
    </div>
  );
}
