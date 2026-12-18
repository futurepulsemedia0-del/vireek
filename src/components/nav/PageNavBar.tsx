import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Breadcrumbs } from '@/components/nav/Breadcrumbs';
import { buildBreadcrumbs } from '@/lib/nav/routeMeta';

/** Back-to-parent link plus breadcrumbs. Renders nothing on the dashboard root. */
export function PageNavBar() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const crumbs = useMemo(() => buildBreadcrumbs(pathname), [pathname]);
  if (crumbs.length < 2) return null;

  const parent = crumbs[crumbs.length - 2]!;
  const parentLabel = parent.dynamic ? parent.fallback : t(parent.labelKey, { defaultValue: parent.fallback });
  const label = t('navflow.backTo', { defaultValue: 'Back to {{page}}', page: parentLabel });

  return (
    <div className="no-print mb-4 flex min-w-0 items-center gap-3">
      <Link
        to={parent.href}
        aria-label={label}
        title={label}
        className="group focus-ring inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-bg-secondary px-3 text-sm font-medium text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary"
      >
        <ArrowLeft
          aria-hidden="true"
          className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover:translate-x-0.5"
        />
        <span className="max-w-[9rem] truncate">{parentLabel}</span>
      </Link>
      <Breadcrumbs className="hidden min-w-0 sm:block" />
    </div>
  );
}
