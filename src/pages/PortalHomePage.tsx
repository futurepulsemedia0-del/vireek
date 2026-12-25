// src/pages/PortalHomePage.tsx
// Root of portal.vireek.com, the empty /track screen and the damaged-link screen. No brand: the host is shared
// by every business, and there is no token here that could tell which one the visitor came from.
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { CalendarClock, Link2, Link2Off } from 'lucide-react';
import { Header } from '@/components/Header';
import { readRememberedJob } from '@/lib/homeowner/homeownerPwa';
import { pt, usePortalLanguage } from '@/lib/portalI18n';

export type PortalHomeVariant = 'home' | 'track' | 'invalid';

const COPY = {
  home: {
    Icon: Link2,
    title: 'Open your secure link',
    body: 'Your service provider sends you a private link by text or email. Open it to see your appointments, quotes, invoices and documents.',
  },
  track: {
    Icon: CalendarClock,
    title: 'No upcoming visit to show',
    body: 'Open the tracking link in your confirmation message. Visits you follow on this device appear here until they are finished.',
  },
  invalid: {
    Icon: Link2Off,
    title: 'This link is not valid',
    body: 'Check that you copied the whole link, or ask your service provider to send it again.',
  },
} as const;

export function PortalHomePage({ variant = 'home' }: { variant?: PortalHomeVariant }) {
  usePortalLanguage(undefined); // follows the visitor's language; direction is applied globally
  const remembered = variant === 'track' ? readRememberedJob() : null;
  const { Icon, title, body } = COPY[variant];

  useEffect(() => {
    document.title = pt('Customer portal');
  });

  if (remembered) return <Navigate to={`/track/${remembered}`} replace />;

  return (
    <div className="flex min-h-screen flex-col bg-bg-primary">
      <Header />
      <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-bg-secondary p-8 text-center shadow-card dark:shadow-card-dark">
          <Icon size={28} className="mx-auto mb-3 text-text-secondary" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-text-primary">{pt(title)}</h1>
          <p className="mt-2 text-sm leading-relaxed text-text-secondary">{pt(body)}</p>
        </div>
      </main>
    </div>
  );
}
