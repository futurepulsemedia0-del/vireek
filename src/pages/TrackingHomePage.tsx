import { Navigate } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { readRememberedJob } from '@/lib/homeowner/homeownerPwa';

/** Opened from the Home Screen icon (start_url /track/): resumes the last followed visit, or explains how to get a link. */
export function TrackingHomePage() {
  const token = readRememberedJob();
  if (token) return <Navigate to={`/track/${token}?source=pwa`} replace />;

  return (
    <div className="flex min-h-screen flex-col bg-bg-primary">
      <Header />
      <main className="flex-1 px-4 py-12">
        <div className="mx-auto w-full max-w-lg rounded-2xl border border-border bg-bg-secondary p-8 text-center shadow-card dark:shadow-card-dark">
          <CalendarClock size={28} className="mx-auto mb-3 text-text-secondary" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-text-primary">No upcoming visit to show</h1>
          <p className="mt-2 text-sm leading-relaxed text-text-secondary">
            Open the tracking link in your confirmation message to see your technician&apos;s arrival time. Visits you
            followed on this device appear here until they are finished.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
