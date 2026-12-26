import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useHostmoveT } from '@/i18n/hostmoveNamespace';
import { APEX_REDIRECT_ON, ENABLED_HOSTS } from '@/lib/appOrigin';
import { PUBLIC_HOST, activeHost, isApexHost, isMovedPath } from '@/lib/hosts';
import { isNative } from '@/lib/native/platform';

type Kind = 'announce' | 'new' | 'hold';

const KEY = (kind: Kind) => `vk_hostmove_notice_${kind}`;

function dismissed(kind: Kind): boolean {
  try {
    return window.localStorage.getItem(KEY(kind)) === '1';
  } catch {
    return false;
  }
}

/** Tells signed-in people about the move before it happens, and new arrivals why they must sign in again. */
export function HostNotice({ held }: { held: boolean }) {
  const { pathname } = useLocation();
  const { session, loading } = useAuth();
  const { t } = useHostmoveT();
  const [closed, setClosed] = useState<Kind | null>(null);

  if (isNative() || !ENABLED_HOSTS.has('app') || loading) return null;
  const host = window.location.hostname;
  let kind: Kind | null = null;
  if (held) kind = 'hold';
  else if (activeHost(host, ENABLED_HOSTS)?.id === 'app') kind = !session && pathname === '/login' ? 'new' : null;
  else if (!APEX_REDIRECT_ON && session && isApexHost(host) && isMovedPath(pathname)) kind = 'announce';

  if (!kind || closed === kind || (kind !== 'hold' && dismissed(kind))) return null;

  const close = () => {
    try {
      window.localStorage.setItem(KEY(kind), '1');
    } catch {
      /* storage blocked: the notice returns next visit */
    }
    setClosed(kind);
  };
  const link = 'focus-ring inline-flex min-h-[44px] items-center text-xs font-semibold text-accent underline';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[94] flex justify-center px-3 pb-[env(safe-area-inset-bottom)]">
      <div role="status" className="pointer-events-auto w-full max-w-md rounded-xl border border-border bg-bg-secondary px-4 py-3 text-sm text-text-primary shadow-card dark:shadow-card-dark">
        <p className="font-semibold">{t(`${kind}Title`)}</p>
        <p className="mt-1 text-text-secondary">{t(`${kind}Body`)}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          {kind === 'new' && <a className={link} href={`https://${PUBLIC_HOST}/app-move`}>{t('oldLink')}</a>}
          {kind === 'hold' && <a className={link} href="/app-move">{t('details')}</a>}
          <button type="button" onClick={close} className="focus-ring ms-auto min-h-[44px] rounded-lg border border-border px-3 text-xs font-semibold">
            {t('dismiss')}
          </button>
        </div>
      </div>
    </div>
  );
}
