import { useEffect } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { APP_HOST, PUBLIC_HOST, customerOrigin, isCustomerPath, parseEnabledHosts, toConsolePath } from '@/lib/hosts';

const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/** Legacy /staff links move to clean paths, customer links go back to the product, the rest is a 404. */
export function NotFoundPage() {
  const { t } = useTranslation('one');
  const { pathname, search, hash } = useLocation();
  const clean = toConsolePath(pathname);
  const external = isCustomerPath(pathname)
    ? `${customerOrigin(ENABLED_HOSTS, PUBLIC_HOST, APP_HOST)}${pathname}${search}${hash}`
    : null;

  useEffect(() => {
    if (external) window.location.replace(external);
  }, [external]);

  if (clean !== null) return <Navigate to={`${clean}${search}${hash}`} replace />;
  if (external) return null;
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-page-title">{t('notFoundTitle')}</h1>
      <p className="mt-2 text-sm text-text-secondary">{t('notFoundSub')}</p>
      <p className="mt-6 flex justify-center gap-4 text-sm font-semibold">
        <Link to="/" className="focus-ring rounded-control text-accent underline">{t('backHome')}</Link>
        <a href={`https://${PUBLIC_HOST}/`} className="focus-ring rounded-control text-accent underline">{t('publicSite')}</a>
      </p>
    </main>
  );
}
