import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { useAuth, type UserPermissions } from '@/contexts/AuthContext';
import { canOpenPath } from '@/lib/surface/routeAccess';

interface Item {
  href: string;
  ownerOnly?: boolean;
  requiresPermission?: keyof UserPermissions;
}

/** Shows a "no access" notice instead of the page, so the page never mounts or fetches. */
export function RouteAccessGuard({ items, children }: { items: readonly Item[]; children: ReactNode }) {
  const { pathname } = useLocation();
  const { isOwner, permissions } = useAuth();
  const { t } = useTranslation('dashboard');

  const allowed = canOpenPath(pathname, items, (item) => {
    if (isOwner) return true;
    if (item.ownerOnly) return false;
    return item.requiresPermission ? Boolean(permissions[item.requiresPermission]) : true;
  });
  if (allowed) return <>{children}</>;

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-24 text-center">
      <Lock className="h-8 w-8 text-text-muted" aria-hidden="true" />
      <h1 className="text-page-title text-text-primary">{t('nav.noAccess.title', { defaultValue: 'You don’t have access to this page' })}</h1>
      <p className="text-sm text-text-secondary">{t('nav.noAccess.body', { defaultValue: 'Ask the account owner to give you permission.' })}</p>
      <Link to="/dashboard" className="focus-ring rounded-lg text-sm font-medium text-accent hover:underline">
        {t('nav.noAccess.back', { defaultValue: 'Go to overview' })}
      </Link>
    </div>
  );
}
