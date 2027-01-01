// src/pages/PortalHomePage.tsx
// Root of portal.vireek.com, the empty /track screen and the damaged-link screen. No brand: the host is shared
// by every business, and there is no token here that could tell which one the visitor came from.
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Header } from '@/components/Header';
import { PortalLinkForm } from '@/components/portal/PortalLinkForm';
import { VisitPanel } from '@/components/portal/VisitPanel';
import { readRememberedJob } from '@/lib/homeowner/homeownerPwa';
import { pt, usePortalLanguage } from '@/lib/portalI18n';

export type PortalHomeVariant = 'home' | 'track' | 'invalid';

const COPY = {
  home: {
    title: 'Open your secure link',
    body: 'Your service provider sends you a private link by text or email. Open it to see your appointments, quotes, invoices and documents.',
  },
  track: {
    title: 'No upcoming visit to show',
    body: 'Open the tracking link in your confirmation message. Visits you follow on this device appear here until they are finished.',
  },
  invalid: {
    title: 'This link is not valid',
    body: 'Check that you copied the whole link, or ask your service provider to send it again.',
  },
} as const;

export function PortalHomePage({ variant = 'home' }: { variant?: PortalHomeVariant }) {
  usePortalLanguage(undefined); // follows the visitor's language; direction is applied globally
  const remembered = variant === 'track' ? readRememberedJob() : null;
  const { title, body } = COPY[variant];

  useEffect(() => {
    document.title = pt('Customer portal');
  });

  if (remembered) return <Navigate to={`/track/${remembered}`} replace />;

  return (
    <div className="flex min-h-screen flex-col bg-bg-primary">
      <Header />
      <main id="main-content" className="mx-auto grid w-full max-w-7xl flex-1 gap-10 px-4 pb-6 sm:px-6 lg:grid-cols-2">
        <section className="flex flex-col justify-center py-10 lg:pe-10">
          <h1 className="font-display text-display-2xl text-balance text-text-primary">{pt(title)}</h1>
          <p className="mt-6 max-w-md text-copy-lg text-text-secondary">{pt(body)}</p>
          <PortalLinkForm />
          <ul className="mt-16 grid max-w-md grid-cols-2 gap-x-6 text-text-primary">
            {['Track your visit', 'Approve quotes', 'Pay invoices', 'Sign documents'].map((t) => (
              <li key={t} className="border-t border-border py-3 text-sm font-medium">{pt(t)}</li>
            ))}
          </ul>
        </section>
        <VisitPanel />
      </main>
    </div>
  );
}
