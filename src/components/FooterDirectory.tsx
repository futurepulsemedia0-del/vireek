import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { LEGAL_GROUPS, NAV_GROUPS } from './footerData';

const GROUPS = [...NAV_GROUPS, ...LEGAL_GROUPS];

/** Fully expanded footer link directory. `extra` carries the privacy and accessibility controls. */
export function FooterDirectory({ extra }: { extra: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <div className="border-t border-on-inverse/15 pt-12">
      <div className="columns-2 gap-x-8 md:columns-3 lg:columns-5">
        {GROUPS.map((group) => (
          <div key={group.key} className="mb-10 break-inside-avoid">
            <h3 className="mb-3 text-[15px] font-medium text-on-inverse">
              {t(group.key, { defaultValue: group.title })}
            </h3>
            <ul>
              {group.links.map(([label, href]) => (
                <li key={href}>
                  <Link
                    to={href}
                    aria-current={pathname === href ? 'page' : undefined}
                    className="focus-ring inline-block rounded py-1.5 text-[14px] leading-snug text-on-inverse-muted underline-offset-4 transition-colors hover:text-on-inverse hover:underline aria-[current=page]:text-on-inverse"
                  >
                    {t(`footerLinks.${href}`, { defaultValue: label })}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {extra}
    </div>
  );
}
