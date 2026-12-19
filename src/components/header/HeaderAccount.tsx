import { Link } from 'react-router-dom';
import { Tooltip } from '@/components/ui/Tooltip';
import { useAuth } from '@/contexts/AuthContext';

/** "Ada Lovelace" → "AL", "ada@x.com" → "A". Array.from keeps non-Latin and astral characters whole. */
function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words.slice(0, 1);
  return picked.map((w) => Array.from(w)[0]).join('\u200C').toLocaleUpperCase();
}

/** Signed-in avatar shown beside the Dashboard button. Render only when a user exists. */
export function HeaderAccount() {
  const { user, profile } = useAuth();
  const email = user?.email ?? '';
  const name = profile?.full_name?.trim() ?? '';
  const label = name || email;

  if (!label) return null;

  return (
    <Tooltip
      side="bottom"
      delayMs={150}
      content={
        <span className="flex flex-col" dir="auto">
          {name && <span className="font-semibold">{name}</span>}
          {email && <span className="break-all text-text-secondary">{email}</span>}
        </span>
      }
    >
      <Link
        to="/dashboard/settings"
        aria-label={label}
        className="focus-ring hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-bg-tertiary text-[0.6875rem] font-semibold text-text-primary transition-shadow duration-150 hover:ring-2 hover:ring-accent/40 lg:flex"
      >
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" width={32} height={32} decoding="async" referrerPolicy="no-referrer" className="h-full w-full rounded-full object-cover" />
        ) : (
          <span aria-hidden="true">{getInitials(label)}</span>
        )}
      </Link>
    </Tooltip>
  );
}
