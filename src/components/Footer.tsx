import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { isOnPortalHost } from '@/lib/portalHost';
import {
  ArrowUpRight,
  ChevronDown,
  Mail,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { PlatformEndorsement, EndorsementStructuredData } from '@/components/brand/PlatformEndorsement';
import { getEndorsementLineForPath } from '@/lib/brand/platformEndorsement';
import { openAccessibilityCenter } from '@/lib/uiEvents';
import { FooterLogo } from '@/components/brand/FooterLogo';
import {
  ACCORDION_ROWS,
  CONTACT_EMAIL,
  SOCIAL_LINKS,
  type AccordionRowData,
  type Group,
} from './footerData';
import { FooterDirectory } from './FooterDirectory';
/*
 * Black footer in both themes: a logo, one accordion and three short columns. Every colour is an on-inverse token.
 * Never use text-text-* or border-border in here: those follow the PAGE theme and turn dark-on-dark on this panel.
 * The footer's sans typeface is set in styles/sample-type.css.
 */

const CONTAINER = 'relative mx-auto max-w-[96rem] px-8 md:px-16';
/** 12 columns, 32px gutters: logo and legal take 1-4, content takes 5-12. */
const GRID = 'grid grid-cols-1 lg:grid-cols-12 lg:gap-x-8';
const TEXT_LINK = 'focus-ring rounded text-on-inverse-muted transition-colors hover:text-on-inverse';
/** Muted by default, bright on hover and keyboard focus. */
const QUIET = 'focus-ring rounded text-on-inverse-muted transition-colors duration-200 hover:text-on-inverse focus-visible:text-on-inverse';
const UTILITY = `${QUIET} inline-flex min-h-touch items-center`;
const ICON_LINK = `${QUIET} inline-flex h-11 w-11 items-center justify-center`;

/* ------------------------------------------------------------------ */
/*  Accordion row. Links stay in the DOM when closed (SEO).            */
/*  From md up the links sit beside the title, in the right half.      */
/* ------------------------------------------------------------------ */

/** Hovering or keyboard-focusing one item softens its siblings. */
const DIM_ROWS =
  '[@media(hover:hover)]:[&:has(>li>h3>button:hover)>li>h3>button:not(:hover):not([aria-expanded=true])]:opacity-60 [&:has(>li>h3>button:focus-visible)>li>h3>button:not(:focus-visible):not([aria-expanded=true])]:opacity-60';
const DIM_LINKS =
  '[@media(hover:hover)]:[&:has(a:hover)_a:not(:hover)]:opacity-60 [&:has(a:focus-visible)_a:not(:focus-visible)]:opacity-60';

/** Closed content uses hidden="until-found", so Ctrl+F still finds it and opens the row. */
function useUntilFound(open: boolean, onFound: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const found = useRef(onFound);
  found.current = onFound;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const delay = first.current ? 0 : 300; // let the closing animation finish
    first.current = false;
    if (open) {
      el.removeAttribute('hidden');
      return;
    }
    const timer = window.setTimeout(() => el.setAttribute('hidden', 'until-found'), delay);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onMatch = () => found.current();
    el.addEventListener('beforematch', onMatch);
    return () => el.removeEventListener('beforematch', onMatch);
  }, []);

  return ref;
}

function AccordionRow({ row, open, onToggle, extra }: { row: AccordionRowData; open: boolean; onToggle: () => void; extra?: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const panelId = useId();
  const contentRef = useUntilFound(open, onToggle);

  return (
    <li data-accordion-row className="border-b border-on-inverse/15 md:min-h-16">
      <h3>
        <button
          type="button"
          data-accordion-header
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className={`focus-ring flex h-[52px] w-full items-center justify-between gap-4 rounded text-start text-[15px] font-normal transition-[color,opacity] duration-base hover:text-on-inverse focus-visible:text-on-inverse md:h-16 md:text-[17px] ${
            open ? 'text-on-inverse' : 'text-on-inverse-muted/80'
          }`}
        >
          {t(row.key, { defaultValue: row.title })}
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-slow ease-out-expo motion-reduce:transition-none ${open ? 'rotate-180 text-accent-graphic' : ''}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </button>
      </h3>

      <div
        id={panelId}
        className={`pointer-events-none grid transition-[grid-template-rows,opacity] duration-slow ease-out-expo motion-reduce:transition-none md:-mt-16 md:ms-[50%] ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          {/* md:pt-3 lines the first 40px link up with the 64px row title */}
          <div ref={contentRef} className="md:pe-12 md:pt-3 [&[hidden=until-found]]:!block [&[hidden=until-found]]:[content-visibility:hidden]">
            {row.sections.map((section: Group) => (
              <div key={section.key} className="overflow-hidden">
                {row.sections.length > 1 && (
                  <h4 className="pb-1 pt-6 text-xs font-medium text-on-inverse-muted">{t(section.key, { defaultValue: section.title })}</h4>
                )}
                {/* -mb-px lets the clipped wrapper hide the last hairline, so it never doubles the row border */}
                <ul className={`-mb-px ${DIM_LINKS}`}>
                  {section.links.map(([label, href]) => {
                    const current = pathname === href;
                    return (
                      <li key={href} className="border-b border-on-inverse/15">
                        <Link
                          to={href}
                          aria-current={current ? 'page' : undefined}
                          className={`focus-ring group/link pointer-events-auto flex min-h-12 items-center justify-between gap-3 rounded py-2 text-[15px] md:min-h-10 transition-[color,opacity] duration-200 hover:text-on-inverse focus-visible:text-on-inverse ${
                            current ? 'font-normal text-on-inverse' : 'text-on-inverse-muted'
                          }`}
                        >
                          <span>{t(`footerLinks.${href}`, { defaultValue: label })}</span>
                          <ArrowUpRight
                            className="h-4 w-4 shrink-0 -translate-x-1 translate-y-1 text-accent-graphic opacity-0 transition-[opacity,transform] duration-200 group-hover/link:translate-x-0 group-hover/link:translate-y-0 group-hover/link:opacity-100 group-focus-visible/link:translate-x-0 group-focus-visible/link:translate-y-0 group-focus-visible/link:opacity-100 motion-reduce:transform-none motion-reduce:transition-none rtl:-scale-x-100"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {extra}
          </div>
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/*  Link list: a plain accordion. Every link stays in the DOM.         */
/* ------------------------------------------------------------------ */

function LinkList({ directory }: { directory: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [openRows, setOpenRows] = useState<readonly string[]>([]);
  const toggle = (key: string) => setOpenRows((rows) => (rows.includes(key) ? rows.filter((k) => k !== key) : [...rows, key]));

  // A new page starts with a closed list.
  useEffect(() => setOpenRows([]), [pathname]);

  // Privacy and accessibility controls must stay reachable: they live inside the legal row.
  const legalExtra = (
    <div className="pointer-events-auto flex flex-col items-start border-t border-on-inverse/15 py-2 text-[15px]">
      <Link to="/sitemap" className={UTILITY}>
        {t('footerLinks./sitemap', { defaultValue: 'Sitemap' })}
      </Link>
      <BottomButton onClick={() => window.dispatchEvent(new Event('vireek:open-consent'))}>
        {t('footer.cookiePreferences', { defaultValue: 'Cookie Preferences' })}
      </BottomButton>
      <BottomButton onClick={openAccessibilityCenter}>
        {t('footer.accessibilityPreferences', { defaultValue: 'Accessibility Preferences' })}
      </BottomButton>
    </div>
  );
  if (directory) return <FooterDirectory extra={legalExtra} />;
  return (
    <ul className={`border-t border-on-inverse/15 ${DIM_ROWS}`}>
      {ACCORDION_ROWS.map((row) => (
        <AccordionRow
          key={row.key}
          row={row}
          open={openRows.includes(row.key)}
          onToggle={() => toggle(row.key)}
          extra={row.key === 'footer.legal' ? legalExtra : undefined}
        />
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/*  Small pieces                                                       */
/* ------------------------------------------------------------------ */

function BottomButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={UTILITY}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Footer                                                             */
/* ------------------------------------------------------------------ */

export function Footer({ directory = false }: { directory?: boolean }) {
  return isOnPortalHost() ? null : <SiteFooter directory={directory} />;
}

function SiteFooter({ directory }: { directory: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const showEndorsement = getEndorsementLineForPath(pathname) !== null;
  const heading = 'font-sans text-[17px] font-medium tracking-normal text-on-inverse';

  return (
    <footer data-site-footer className="relative isolate overflow-clip bg-surface-inverse font-sans text-on-inverse">
      <div className={CONTAINER}>
        {/* Logo (columns 1-4) | link list (columns 5-12) */}
        <div className={`${GRID} pt-16 lg:pt-24`}>
          <div className="mb-12 lg:col-span-4 lg:mb-0">
            <FooterLogo />
          </div>
          <nav aria-label="Footer" className={`min-w-0 ${directory ? 'lg:col-span-12 lg:mt-12' : 'lg:col-span-8'}`}>
            <LinkList directory={directory} />
          </nav>
        </div>

        {/* Legal and social (1-4) | mission (5-8) | log in (9-12). On mobile: mission, log in, legal. */}
        <div className={`${GRID} gap-y-10 py-20 lg:py-24`}>
          <div className="lg:col-span-4 lg:col-start-5 lg:row-start-1">
            <h2 className={heading}>{t('footer.missionTitle', { defaultValue: 'Our mission' })}</h2>
            <p className="max-w-md text-[15px] leading-relaxed text-on-inverse-muted/80 lg:text-[17px]">
              {t('footer.mission', {
                defaultValue:
                  'No home-service business should lose a job to a missed call. Vireek answers day and night, qualifies each lead and escalates urgent work to your team.',
              })}
            </p>
          </div>

          <div className="lg:col-span-4 lg:col-start-9 lg:row-start-1">
            <h2 className={heading}>{t('footer.logIn', { defaultValue: 'Log in' })}</h2>
            <ul>
              {(
                [
                  ['footer.dashboard', 'Vireek dashboard', '/login'],
                  ['footer.ctaButton', 'Start free', '/signup'],
                ] as const
              ).map(([key, label, href]) => (
                <li key={href}>
                  <Link to={href} className={`${UTILITY} gap-1.5 text-[15px] lg:!min-h-[33px] lg:text-[17px]`}>
                    {t(key, { defaultValue: label })}
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-60 rtl:-scale-x-100" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="text-[13px] leading-relaxed text-on-inverse-muted/80 lg:col-span-4 lg:col-start-1 lg:row-start-1 lg:text-[15px]">
            <p>
              © {new Date().getFullYear()} Vireek. {t('footer.rightsReserved')}
            </p>
            {showEndorsement && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <PlatformEndorsement />
                <Link to="/legal/company" className={`${TEXT_LINK} underline-offset-2 hover:underline`}>
                  {t('footer.companyInfo', { defaultValue: 'Company information' })}
                </Link>
                <EndorsementStructuredData />
              </div>
            )}
            <ul className="-ms-3 mt-2 flex flex-wrap items-center">
              {SOCIAL_LINKS.map(({ label, href, icon }) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Vireek on ${label}`} title={label} className={ICON_LINK}>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-[22px] w-[22px]" aria-hidden="true">
                      <path d={icon} />
                    </svg>
                  </a>
                </li>
              ))}
              <li>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  aria-label={t('footer.emailUs', { defaultValue: 'Email Vireek' })}
                  title={CONTACT_EMAIL}
                  className={ICON_LINK}
                >
                  <Mail className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
