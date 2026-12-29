// src/components/community/CommunityLayout.tsx
// Forum chrome: the dashboard layout on the product hosts, a light header on community.vireek.com.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { onCommunityHost } from '@/lib/communityHost';
import { supabase } from '@/lib/supabase';

export function CommunityLayout({ activeLabel, children }: { activeLabel: string; children: ReactNode }) {
  const { user } = useAuth();
  if (!onCommunityHost()) return <DashboardLayout activeLabel={activeLabel}>{children}</DashboardLayout>;

  const link = 'focus-ring inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-text-primary hover:text-accent';
  return (
    <div className="min-h-screen bg-bg-primary">
      <header className="border-b border-border">
        <nav aria-label="Community" className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2">
          <Link to="/" className={`${link} me-auto`}>Vireek Community</Link>
          <Link to="/forum" className={link}>Forum</Link>
          {user && (
            // Local scope: signing out here must not end the sessions on other devices.
            <button type="button" className={link} onClick={() => void supabase.auth.signOut({ scope: 'local' })}>
              Sign out
            </button>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
