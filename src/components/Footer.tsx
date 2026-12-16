import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  Loader2,
  Mail,
  Phone,
  Search,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { SARAH_PHONE } from '@/lib/site';
import { SARAH_PHONE_DISPLAY } from '@/lib/homeContent';
import { CurrencySwitcher } from '@/components/CurrencySwitcher';
import { PlatformEndorsement, EndorsementStructuredData } from '@/components/brand/PlatformEndorsement';
import { getEndorsementLineForPath } from '@/lib/brand/platformEndorsement';
import { openAccessibilityCenter } from '@/lib/uiEvents';
import { AppInstallCta } from '@/components/AppInstallCta';
import { Logo } from '@/components/brand/Logo';
import {
  ACCORDION_ROWS,
  CONTACT_EMAIL,
  LEGAL_GROUPS,
  NAV_GROUPS,
  SOCIAL_LINKS,
  type AccordionRowData,
  type Group,
} from './footerData';

/*
 * Colour (v6): the footer is Anthropic's black footer. One solid ink panel (`bg-surface-inverse`, Slate #141413 in the
 * light theme), Ivory text, Mid Gray (#B0AEA5) for quiet text, hairlines at 15% Ivory, Clay only for small accents
 * (chevrons, arrows, subscribe hover). Every text colour below is an on-inverse token the palette solver already proves
 * on this panel (Ivory 17.5:1, Mid Gray 8.3:1 light / 6.7:1 dark). Never use text-text-* or border-border in here:
 * those follow the PAGE theme and turn dark-on-dark on this panel.
 */

/* ------------------------------------------------------------------ */
/*  Shared styles                                                      */
/* ------------------------------------------------------------------ */

const CONTAINER = 'relative mx-auto max-w-[90rem] px-6 lg:px-10';
/** Left column (logo, social) and right column (everything else): the same split on every section. */
const ROW = 'grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16';
/** Inside the right column: two equal halves, matching where accordion links start. */
const HALVES = 'grid gap-10 md:grid-cols-2';

const BUTTON =
  'focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-interactive duration-base ease-out-expo motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0';
const TEXT_LINK = 'focus-ring rounded text-on-inverse-muted transition-colors hover:text-on-inverse';
/** Muted by default, bright on hover and keyboard focus. */
const QUIET = 'focus-ring rounded text-on-inverse-muted transition-colors duration-200 hover:text-on-inverse focus-visible:text-on-inverse';
const UTILITY = `${QUIET} inline-flex min-h-touch items-center`;
const ICON_LINK = `${QUIET} inline-flex h-11 w-11 items-center justify-center`;

const MAX_RESULTS = 24;

/** Lower-cases and drops punctuation, so "text back" finds "SMS Text-Back". Keeps non-Latin letters. */
const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/* ------------------------------------------------------------------ */
/*  Scroll reveal                                                      */
/* ------------------------------------------------------------------ */

/** Content is visible by default (prerender, no JS); it is only hidden if it starts below the fold. */
function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setHidden(true);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setHidden(false);
      observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`transition-interactive duration-slow ease-out-expo ${hidden ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100'} ${className}`}
    >
      {children}
    </div>
  );
}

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

function AccordionRow({ row, open, onToggle }: { row: AccordionRowData; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const panelId = useId();
  const contentRef = useUntilFound(open, onToggle);

  return (
    <li data-accordion-row className="border-b border-on-inverse/15 md:min-h-[58px]">
      <h3>
        <button
          type="button"
          data-accordion-header
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className={`focus-ring flex h-14 w-full items-center justify-between gap-4 rounded text-start text-[0.9375rem] font-normal transition-[color,opacity] duration-base hover:text-on-inverse focus-visible:text-on-inverse md:h-[58px] ${
            open ? 'text-on-inverse' : 'text-on-inverse-muted'
          }`}
        >
          {t(row.key, { defaultValue: row.title })}
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-slow ease-out-expo motion-reduce:transition-none ${open ? 'rotate-180 text-accent-graphic' : ''}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </button>
      </h3>

      <div
        id={panelId}
        className={`pointer-events-none grid transition-[grid-template-rows,opacity] duration-slow ease-out-expo motion-reduce:transition-none md:-mt-[58px] md:ms-[50%] ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          {/* From md up, links and titles share the same 58px row height, so no offset is needed */}
          <div ref={contentRef} className="md:pe-12 [&[hidden=until-found]]:!block [&[hidden=until-found]]:[content-visibility:hidden]">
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
                          className={`focus-ring group/link pointer-events-auto flex min-h-12 items-center justify-between gap-3 rounded py-2 text-[0.9375rem] md:min-h-[58px] transition-[color,opacity] duration-200 hover:text-on-inverse focus-visible:text-on-inverse ${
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
          </div>
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/*  Link finder: logo on the left, search + accordion on the right.    */
/*  Every link stays in the DOM; search and accordion only change      */
/*  what is displayed.                                                 */
/* ------------------------------------------------------------------ */

function LinkFinder() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [openRows, setOpenRows] = useState<readonly string[]>([]);

  const toggle = (key: string) => setOpenRows((rows) => (rows.includes(key) ? rows.filter((k) => k !== key) : [...rows, key]));

  // A new page starts with a closed list and an empty search.
  useEffect(() => {
    setQuery('');
    setOpenRows([]);
  }, [pathname]);

  // "/" focuses the search, only while the finder is on screen and nobody is typing.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect || rect.top > window.innerHeight || rect.bottom < 0) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const needle = normalize(query);
  const results = useMemo(() => {
    if (!needle) return [];
    const seen = new Set<string>();
    return [...NAV_GROUPS, ...LEGAL_GROUPS]
      .flatMap((group) => {
        const groupTitle = t(group.key, { defaultValue: group.title });
        const groupHay = normalize(group.title + groupTitle);
        return group.links.map(([text, href]) => {
          const name = t(`footerLinks.${href}`, { defaultValue: text });
          const names = [normalize(name), normalize(text)];
          const score = names.some((n) => n.startsWith(needle))
            ? 0
            : names.some((n) => n.includes(needle))
              ? 1
              : normalize(href).includes(needle) || groupHay.includes(needle)
                ? 2
                : -1;
          return { name, href, groupTitle, score };
        });
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => a.score - b.score)
      .filter((item) => {
        if (seen.has(item.href)) return false;
        seen.add(item.href);
        return true;
      });
  }, [needle, t]);

  const shown = results.slice(0, MAX_RESULTS);

  const focusResult = (index: number) => resultsRef.current?.querySelectorAll('a')[index]?.focus();

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') setQuery('');
    if (e.key === 'Enter' && results[0]) navigate(results[0].href);
    if (e.key === 'ArrowDown' && shown.length) {
      e.preventDefault();
      focusResult(0);
    }
  };

  const onResultKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const links = Array.from(e.currentTarget.querySelectorAll('a'));
    const index = links.indexOf(e.target as HTMLAnchorElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusResult(Math.min(index + 1, links.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (index <= 0) inputRef.current?.focus();
      else focusResult(index - 1);
    } else if (e.key === 'Escape') {
      setQuery('');
      inputRef.current?.focus();
    }
  };

  // Arrow keys, Home and End move between headers; Escape closes the open one.
  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const headers = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-accordion-header]'));
    if (e.key === 'Escape') {
      const header = (e.target as HTMLElement).closest('[data-accordion-row]')?.querySelector<HTMLButtonElement>('[data-accordion-header]');
      if (header?.getAttribute('aria-expanded') === 'true') {
        header.click();
        header.focus();
      }
      return;
    }
    const index = headers.indexOf(e.target as HTMLButtonElement);
    if (index < 0) return;
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: headers.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    headers[(next + headers.length) % headers.length].focus();
  };

  return (
    <div ref={rootRef} className={ROW}>
      {/* Left: logo stays in view while the long list scrolls. tone="white": the wordmark is Ivory on the black panel in both themes */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <Logo variant="wordmark" size={34} tone="white" />
      </div>

      {/* Right: search, then results or accordion */}
      <div className="min-w-0">
        <div role="search" className="relative border-y border-on-inverse/15 transition-colors focus-within:border-on-inverse">
          <Search className="pointer-events-none absolute start-0 top-1/2 h-4 w-4 -translate-y-1/2 text-on-inverse-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="go"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            aria-label={t('footer.searchLabel', { defaultValue: 'Search all pages' })}
            aria-controls={`${id}-results`}
            placeholder={t('footer.searchPlaceholder', { defaultValue: 'Search all pages…' })}
            className="h-14 w-full bg-transparent pe-14 ps-9 text-base font-normal text-on-inverse outline-none placeholder:text-on-inverse-muted md:h-[58px] md:text-[0.9375rem]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={t('footer.searchClear', { defaultValue: 'Clear search' })}
              className="focus-ring absolute end-0 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-on-inverse-muted hover:text-on-inverse"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="absolute end-0 top-1/2 hidden -translate-y-1/2 rounded-md border border-on-inverse/25 px-2 py-0.5 font-mono text-xs text-on-inverse-muted md:block"
            >
              /
            </kbd>
          )}
        </div>

        <p aria-live="polite" className="sr-only">
          {needle ? t('footer.searchCount', { defaultValue: '{{total}} results', total: results.length }) : ''}
        </p>

        {/* Results */}
        <div id={`${id}-results`} className={needle ? 'md:min-h-[24rem]' : 'hidden'}>
          {shown.length > 0 ? (
            <ul ref={resultsRef} onKeyDown={onResultKey}>
              {shown.map((item) => (
                <li key={item.href} className="border-b border-on-inverse/15">
                  <Link
                    to={item.href}
                    className="focus-ring group/result flex min-h-14 items-center justify-between gap-4 rounded py-3 text-on-inverse transition-colors md:min-h-[58px]"
                  >
                    <span className="text-[0.9375rem] font-normal">{item.name}</span>
                    <span className="flex shrink-0 items-center gap-3 text-sm text-on-inverse-muted">
                      {item.groupTitle}
                      <ArrowUpRight
                        className="h-4 w-4 opacity-40 transition-opacity group-hover/result:opacity-100 group-focus-visible/result:opacity-100 rtl:-scale-x-100"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-12 text-[0.9375rem] font-normal text-on-inverse-muted">
              {t('footer.searchEmpty', { defaultValue: 'No page matches that. Try another word.' })}
            </p>
          )}
        </div>

        <ul onKeyDown={onListKey} className={needle ? 'hidden' : DIM_ROWS}>
          {ACCORDION_ROWS.map((row) => (
            <AccordionRow key={row.key} row={row} open={openRows.includes(row.key)} onToggle={() => toggle(row.key)} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Newsletter                                                         */
/* ------------------------------------------------------------------ */

type NewsletterState = 'idle' | 'loading' | 'success' | 'error';

function FooterNewsletter() {
  const { t } = useTranslation();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [state, setState] = useState<NewsletterState>('idle');
  const [message, setMessage] = useState('');
  const busy = state === 'loading' || state === 'success';

  const fail = (text: string) => {
    setState('error');
    setMessage(text);
    inputRef.current?.focus();
  };

  const succeed = () => {
    setState('success');
    setMessage(t('footer.newsletterSuccess'));
    setEmail('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const value = email.trim().toLowerCase();
    if (!value) return fail(t('footer.emailRequired', { defaultValue: 'Please enter your email address.' }));
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return fail(t('footer.emailInvalid', { defaultValue: 'Please enter a valid email address.' }));
    }
    // Honeypot: real visitors never fill this field, so bots get a fake success.
    if (trap) return succeed();

    setState('loading');
    setMessage('');
    try {
      const { error } = await supabase.from('newsletter_subscribers').insert({ email: value });
      // 23505 = already subscribed. Treated as success so we never reveal who is on the list.
      if (error && error.code !== '23505') throw error;
      succeed();
    } catch {
      fail(t('footer.genericError', { defaultValue: 'Something went wrong. Please try again.' }));
    }
  };

  return (
    <div className={`${ROW} py-14`}>
      <h3 className="text-sm font-medium text-on-inverse">{t('footer.newsletterTitle')}</h3>

      <div className={HALVES}>
        <div>
          <p className="text-[0.9375rem] leading-relaxed text-on-inverse-muted">{t('footer.newsletterSubtitle')}</p>
          <p className="mt-3 text-xs text-on-inverse-muted">
            {t('footer.newsletterConsent', { defaultValue: 'By subscribing you agree to receive our emails. Unsubscribe anytime' })} ·{' '}
            <Link to="/privacy" className="focus-ring rounded underline underline-offset-2">
              {t('footerLinks./privacy', { defaultValue: 'Privacy' })}
            </Link>
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="w-full">
          <div
            className={`flex items-center gap-2 border-b transition-colors ${
              state === 'error' ? 'border-danger' : 'border-on-inverse/25 focus-within:border-on-inverse hover:border-on-inverse-muted'
            }`}
          >
            <input
              ref={inputRef}
              type="email"
              name="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              disabled={busy}
              placeholder={t('footer.newsletterPlaceholder')}
              aria-label={t('footer.emailLabel', { defaultValue: 'Email address' })}
              aria-invalid={state === 'error'}
              aria-describedby={statusId}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state === 'error') {
                  setState('idle');
                  setMessage('');
                }
              }}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-on-inverse outline-none placeholder:text-on-inverse-muted disabled:opacity-60 md:text-[0.9375rem]"
            />
            <button
              type="submit"
              disabled={busy}
              className="focus-ring group/sub inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold text-on-inverse transition-colors hover:text-accent-graphic disabled:opacity-70"
            >
              {state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {state === 'success' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              {state === 'loading'
                ? t('footer.subscribing', { defaultValue: 'Subscribing…' })
                : state === 'success'
                  ? t('footer.subscribed', { defaultValue: 'Subscribed' })
                  : t('footer.newsletterButton')}
              {state === 'idle' || state === 'error' ? (
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover/sub:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/sub:-translate-x-0.5"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          </div>

          {/* Honeypot: hidden from people and assistive tech */}
          <div aria-hidden="true" className="sr-only">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </div>

          <p
            id={statusId}
            aria-live="polite"
            className={`mt-2 min-h-[1.25rem] text-xs font-medium ${state === 'error' ? 'text-on-inverse' : 'text-success-graphic'}`}
          >
            {message}
          </p>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Small pieces                                                       */
/* ------------------------------------------------------------------ */

function CopyEmail() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the mailto link next to this still works.
    }
  };

  const Icon = copied ? Check : Copy;

  return (
    <div className="flex items-center">
      <a href={`mailto:${CONTACT_EMAIL}`} className={`${UTILITY} gap-2.5 text-sm`}>
        <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
        {CONTACT_EMAIL}
      </a>
      <button type="button" onClick={copy} aria-label={t('footer.copyEmail', { defaultValue: 'Copy email address' })} className={ICON_LINK}>
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? t('footer.copied', { defaultValue: 'Copied' }) : ''}
      </span>
    </div>
  );
}

function BottomButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={UTILITY}>
      {children}
    </button>
  );
}

const scrollToTop = () => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
};

/* ------------------------------------------------------------------ */
/*  Footer                                                             */
/* ------------------------------------------------------------------ */

export function Footer() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The homepage already ends with its own final call to action.
  const showCta = pathname !== '/';
  const showEndorsement = getEndorsementLineForPath(pathname) !== null;

  return (
<footer data-site-footer className="dark relative isolate overflow-clip border-t border-border bg-bg-tertiary font-sans text-text-primary">
      {/* Call to action */}
      {showCta && (
        <div className="relative border-b border-on-inverse/15 bg-ink-glow">
          <div className={`${CONTAINER} flex flex-col gap-8 py-14 md:flex-row md:items-center md:justify-between md:py-20`}>
            <div className="max-w-2xl">
              <h2 className="font-display text-display-lg text-on-inverse">
                {t('footer.ctaTitle', { defaultValue: 'Ready to answer every call?' })}
              </h2>
              <p className="mt-3 text-[0.9375rem] text-on-inverse-muted">
                {t('footer.ctaSubtitle', { defaultValue: 'Sarah works 24/7, so you never lose a job to voicemail.' })}
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
              <Link to="/signup" className={`${BUTTON} group/cta bg-accent text-on-accent hover:shadow-lg hover:brightness-110`}>
                {t('footer.ctaButton', { defaultValue: 'Start free' })}
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover/cta:translate-x-1 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-1"
                  aria-hidden="true"
                />
              </Link>
              <a href={SARAH_PHONE} className={`${BUTTON} border border-on-inverse/25 text-on-inverse hover:border-accent`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Logo | search + accordion */}
      <Reveal>
        <nav aria-label="Footer" className={`${CONTAINER} pb-2 pt-16 md:pt-24`}>
          <LinkFinder />
        </nav>
      </Reveal>

      <div className={CONTAINER}>
        <Reveal>
          <FooterNewsletter />
        </Reveal>

        {/* Social and email | mission | log in */}
        <div className={`${ROW} pb-16 pt-2`}>
          <div className="flex flex-col items-start gap-4">
            <ul className="-ms-3 flex flex-wrap items-center">
              {SOCIAL_LINKS.map(({ label, href, icon }) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Vireek on ${label}`} title={label} className={ICON_LINK}>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                      <path d={icon} />
                    </svg>
                  </a>
                </li>
              ))}
            </ul>
            <CopyEmail />
          </div>

          <div className={HALVES}>
            <div className="max-w-md">
              <h2 className="font-sans text-sm font-medium tracking-normal text-on-inverse">{t('footer.missionTitle', { defaultValue: 'Every call, answered.' })}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-on-inverse-muted">
                {t('footer.mission', {
                  defaultValue:
                    'Vireek is an AI voice receptionist for home-service businesses. It answers, qualifies leads and escalates urgent jobs, day or night.',
                })}
              </p>
            </div>
            <div>
              <h2 className="font-sans text-sm font-medium tracking-normal text-on-inverse">{t('footerLinks./login', { defaultValue: 'Log In' })}</h2>
              <ul className="mt-1">
                {(
                  [
                    ['footer.dashboard', 'Vireek dashboard', '/login'],
                    ['footer.ctaButton', 'Start free', '/signup'],
                  ] as const
                ).map(([key, label, href]) => (
                  <li key={href}>
                    <Link to={href} className={`${UTILITY} gap-1.5 text-[0.9375rem]`}>
                      {t(key, { defaultValue: label })}
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-60 rtl:-scale-x-100" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Preferences and legal line */}
        <div className="flex flex-col gap-3 border-t border-on-inverse/15 py-6 text-xs text-on-inverse-muted">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-x-6">
              <Link to="/sitemap" className={UTILITY}>
                {t('footerLinks./sitemap', { defaultValue: 'Sitemap' })}
              </Link>
              <BottomButton onClick={() => window.dispatchEvent(new Event('vireek:open-consent'))}>
                {t('footer.cookiePreferences', { defaultValue: 'Cookie Preferences' })}
              </BottomButton>
              <BottomButton onClick={openAccessibilityCenter}>
                {t('footer.accessibilityPreferences', { defaultValue: 'Accessibility Preferences' })}
              </BottomButton>
              <p className="flex min-h-touch items-center gap-2">
                <CreditCard className="h-4 w-4 text-on-inverse-muted" aria-hidden="true" />
                {t('footer.securePayments', { defaultValue: 'Secure payments powered by Stripe' })}
              </p>
            </div>
            {/* md:pe-20 keeps "Back to top" clear of the floating chat launcher at the bottom-right */}
            <div className="flex flex-wrap items-center gap-2 md:pe-20">
              {/* 32px pill, 44px touch target */}
              <span className="relative inline-flex before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-1.5 before:rounded-lg before:border before:border-on-inverse/15">
                <CurrencySwitcher className="relative h-11 max-w-[10.5rem] !rounded-lg !border-0 !bg-transparent !px-2 !py-0 !font-medium !text-on-inverse-muted md:!text-xs [&>option]:bg-surface-inverse [&>option]:text-on-inverse" />
              </span>
              <AppInstallCta
                variant="compact"
                className="[&_a]:!h-8 [&_a]:!rounded-lg [&_a]:!border-on-inverse/25 [&_a]:!bg-transparent [&_a]:!px-2.5 [&_a]:!text-xs [&_a]:!text-on-inverse-muted [&_button]:relative [&_button]:!h-8 [&_button]:!min-h-0 [&_button]:!rounded-lg [&_button]:!border-on-inverse/25 [&_button]:!bg-transparent [&_button]:!px-2.5 [&_button]:!text-xs [&_button]:!text-on-inverse-muted [&_button]:after:absolute [&_button]:after:inset-x-0 [&_button]:after:-inset-y-1.5 [&_button]:after:content-[''] [&_a]:relative [&_a]:after:absolute [&_a]:after:inset-x-0 [&_a]:after:-inset-y-1.5 [&_a]:after:content-[''] [&_svg]:!h-3.5 [&_svg]:!w-3.5"
              />
              <button type="button" onClick={scrollToTop} className={`${UTILITY} group/top gap-1.5 ps-4`}>
                {t('footer.backToTop', { defaultValue: 'Back to top' })}
                <ArrowUp className="h-3.5 w-3.5 transition-transform group-hover/top:-translate-y-0.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {showEndorsement && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <PlatformEndorsement />
              <Link to="/legal/company" className={`${TEXT_LINK} underline-offset-2 hover:underline`}>
                {t('footer.companyInfo', { defaultValue: 'Company information' })}
              </Link>
              <EndorsementStructuredData />
            </div>
          )}

          <p>
            © {new Date().getFullYear()} Vireek. {t('footer.rightsReserved')}
          </p>
        </div>
      </div>
    </footer>
  );
}
