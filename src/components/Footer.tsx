import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  GitCompare,
  LifeBuoy,
  Loader2,
  Phone,
  Plug,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { SARAH_PHONE } from '@/lib/site';
import { SARAH_PHONE_DISPLAY } from '@/lib/homeContent';
import { CurrencySwitcher } from '@/components/CurrencySwitcher';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { PlatformEndorsement, EndorsementStructuredData } from '@/components/brand/PlatformEndorsement';
import { getEndorsementLineForPath } from '@/lib/brand/platformEndorsement';
import { openAccessibilityCenter } from '@/lib/uiEvents';
import { AppInstallCta } from '@/components/AppInstallCta';
import { Logo } from '@/components/brand/Logo';

const EMAIL = 'ali@vireek.com';

type LinkItem = readonly [label: string, href: string];
interface Group {
  key: string;
  title: string;
  links: readonly LinkItem[];
}

/* ------------------------------------------------------------------ */
/*  Navigation data: 5 balanced columns, each with stacked groups      */
/* ------------------------------------------------------------------ */

const COLUMNS: readonly (readonly Group[])[] = [
  [
    {
      key: 'footer.product',
      title: 'Product',
      links: [
        ['Features', '/features'],
        ['AI Lead Qualification', '/features/lead-qualification'],
        ['SMS Text-Back', '/features/sms-text-back'],
        ['WhatsApp & Instagram DMs', '/features/whatsapp-instagram-dm'],
        ['Live Escalation', '/features/live-escalation'],
        ['Platform', '/platform'],
        ['Pricing', '/pricing'],
        ['Revenue Calculator', '/calculator'],
        ['Book a Demo', '/demo'],
        ['Security', '/security'],
        ['Security Whitepaper', '/security/whitepaper'],
        ['Enterprise', '/enterprise'],
        ['Switch Guides', '/switch'],
        ['Services', '/services'],
        ['Solutions', '/solutions'],
        ['Free Missed-Call Audit', '/audit'],
        ['Contact Sales', '/contact-sales'],
        ['Start Free', '/signup'],
        ['Log In', '/login'],
      ],
    },
    {
      key: 'footer.useCases',
      title: 'Use Cases',
      links: [
        ['Missed Calls', '/use-cases/missed-calls'],
        ['After-Hours Calls', '/use-cases/after-hours'],
        ['Emergency Dispatch', '/use-cases/emergency-dispatch'],
        ['Estimate Follow-Up', '/use-cases/estimate-follow-up'],
      ],
    },
  ],
  [
    {
      key: 'nav.compare',
      title: 'Compare',
      links: [
        ['All Comparisons', '/compare'],
        ['Full Feature Matrix', '/compare/matrix'],
        ['vs ServiceTitan', '/compare/servicetitan'],
        ['vs Housecall Pro', '/compare/housecall-pro'],
        ['vs Jobber', '/compare/jobber'],
        ['vs Answering Service', '/compare/answering-service'],
        ['vs Avoca AI', '/compare/avoca-ai'],
        ['vs Sameday AI', '/compare/sameday-ai'],
        ['vs Smith.ai', '/compare/smith-ai'],
        ['vs Podium', '/compare/podium'],
        ['vs Numa', '/compare/numa'],
        ['vs Goodcall', '/compare/goodcall'],
        ['vs Rosie & My AI Front Desk', '/compare/rosie-my-ai-front-desk'],
        ['vs FieldRoutes', '/compare/fieldroutes'],
        ['vs Service Fusion', '/compare/service-fusion'],
        ['vs Workiz', '/compare/workiz'],
        ['vs Dialzara', '/compare/dialzara'],
        ['vs Ruby Receptionists', '/compare/ruby-receptionists'],
      ],
    },
    {
      key: 'footer.developers',
      title: 'Developers',
      links: [
        ['Developer Docs', '/docs'],
        ['Marketplace', '/marketplace'],
        ['SDKs (Node.js & Python)', '/sdks'],
        ['Sandbox', '/sandbox'],
        ['API Reference', '/developers/api-reference'],
        ['Quickstarts', '/developers/quickstarts'],
        ['Developer Changelog', '/developers/changelog'],
      ],
    },
  ],
  [
    {
      key: 'footer.learn',
      title: 'Learn',
      links: [
        ['Free Resources', '/resources'],
        ['State of Home Service Calls Report', '/report'],
        ['Blog', '/blog'],
        ['Podcast', '/podcast'],
        ['Academy', '/academy'],
        ['Glossary', '/glossary'],
        ['Insights', '/insights'],
        ['Webinars & Events', '/webinars'],
        ['Events', '/events'],
        ['Case Studies', '/case-studies'],
        ['Customer Stories', '/customers'],
        ['Testimonials', '/testimonials'],
        ['Customer ROI', '/roi'],
      ],
    },
    {
      key: 'footer.support',
      title: 'Support',
      links: [
        ['Help Center', '/help'],
        ['FAQ', '/faq'],
        ['Onboarding Guide', '/onboarding-guide'],
        ['System Requirements', '/system-requirements'],
        ['Status', '/status'],
        ['Changelog', '/changelog'],
        ['Roadmap', '/roadmap'],
        ['Community', '/community'],
        ['Champions', '/ambassador'],
        ['AI vs Human Receptionist', '/ai-receptionist-vs-human-receptionist'],
        ['Agent Readiness', '/agent-readiness'],
      ],
    },
  ],
  [
    {
      key: 'footer.company',
      title: 'Company',
      links: [
        ['About', '/about'],
        ['Manifesto', '/manifesto'],
        ['Leadership', '/leadership'],
        ['Careers', '/careers'],
        ['Talent Board', '/talent'],
        ['Culture & Values', '/culture'],
        ['Press', '/press'],
        ['Brand Guidelines', '/brand'],
        ['Partners', '/partners'],
        ['Affiliate Program', '/affiliate'],
        ['Referral Program', '/referral'],
        ['Beta Program', '/beta'],
        ['Contact', '/contact'],
        ['Speak Up', '/speak-up'],
        ['Become a Partner', '/partner-portal/apply'],
        ['Become a Supplier', '/supplier-portal/apply'],
      ],
    },
    {
      key: 'footer.integrations',
      title: 'Integrations',
      links: [
        ['All Integrations', '/integrations'],
        ['QuickBooks', '/integrations/quickbooks'],
        ['Google Calendar', '/integrations/google-calendar'],
        ['Stripe', '/integrations/stripe'],
        ['Zapier', '/integrations/zapier'],
        ['HubSpot', '/integrations/hubspot'],
        ['Salesforce', '/integrations/salesforce'],
        ['Slack', '/integrations/slack'],
        ['Twilio', '/integrations/twilio'],
        ['Microsoft 365', '/integrations/microsoft-365'],
      ],
    },
  ],
  [
    {
      key: 'footer.industries',
      title: 'Industries',
      links: [
        ['HVAC', '/industries/hvac'],
        ['Plumbing', '/industries/plumbing'],
        ['Roofing', '/industries/roofing'],
        ['Electrical', '/industries/electrical'],
        ['Restoration', '/industries/restoration'],
        ['Locksmith', '/industries/locksmith'],
        ['Pest Control', '/industries/pest-control'],
        ['Lawn Care', '/industries/lawn-care'],
        ['Cleaning', '/industries/cleaning'],
        ['Pool Service', '/industries/pool-service'],
        ['Appliance Repair', '/industries/appliance-repair'],
        ['Solar', '/industries/solar'],
        ['Painting', '/industries/painting'],
        ['All Industries', '/industries'],
        ['Service Areas', '/locations'],
      ],
    },
    {
      key: 'footer.trust',
      title: 'Trust',
      links: [
        ['Trust Center', '/trust'],
        ['Compliance Status', '/trust/compliance'],
        ['Security Portal', '/trust/security'],
        ['How We Verify', '/how-we-verify'],
        ['Verification Methodology', '/methodology/outcome-verification'],
        ['Open Voice Benchmark', '/open-voice-benchmark'],
        ['Fair Sale Promise', '/fair-sale-promise'],
        ['Verified Badge', '/badge'],
        ['Transparency', '/transparency'],
        ['Data Promise', '/data-promise'],
      ],
    },
  ],
];

const LEGAL_GROUPS: readonly Group[] = [
  {
    key: 'footer.privacyData',
    title: 'Privacy & data',
    links: [
      ['Privacy', '/privacy'],
      ['Cookie Policy', '/cookies'],
      ['DPA', '/dpa'],
      ['GDPR Addendum', '/gdpr-dpa'],
      ['CCPA Rights', '/ccpa'],
      ['Data Request', '/data-request'],
      ['Data Retention', '/data-retention'],
      ['Sub-processors', '/subprocessors'],
    ],
  },
  {
    key: 'footer.agreements',
    title: 'Agreements',
    links: [
      ['Terms', '/terms'],
      ['MSA', '/msa'],
      ['SLA', '/sla'],
      ['Billing Terms', '/billing-terms'],
      ['Refund Policy', '/refund-policy'],
      ['SMS Terms', '/sms-terms'],
      ['Acceptable Use', '/acceptable-use-policy'],
      ['Cancel Contract', '/cancel-contract'],
    ],
  },
  {
    key: 'footer.aiSecurity',
    title: 'AI & security',
    links: [
      ['Responsible AI', '/responsible-ai'],
      ['AI Call Disclosure', '/ai-disclosure'],
      ['Call Recording', '/call-recording-consent'],
      ['Vulnerability Disclosure', '/vulnerability-disclosure'],
      ['Incident Response', '/incident-response'],
      ['Export Control', '/export-control'],
    ],
  },
  {
    key: 'footer.notices',
    title: 'Notices',
    links: [
      ['Trademark Policy', '/trademark-policy'],
      ['DMCA & Copyright', '/dmca'],
      ['IP Policy', '/intellectual-property'],
      ['Disclaimer', '/disclaimer'],
      ['Limitation of Liability', '/limitation-of-liability'],
      ['Impressum', '/impressum'],
    ],
  },
  {
    key: 'footer.accessibility',
    title: 'Accessibility',
    links: [
      ['Accessibility Statement', '/accessibility-statement'],
      ['Accessibility', '/accessibility'],
      ['Accessibility Conformance', '/accessibility/conformance'],
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Tabs (md and up). Every group above belongs to exactly one tab.    */
/* ------------------------------------------------------------------ */

const ALL_GROUPS: readonly Group[] = COLUMNS.flat();
const byKey = (key: string) => ALL_GROUPS.find((g) => g.key === key)!;

interface Tab {
  id: string;
  title: string;
  groups: readonly { group: Group; wide?: boolean }[];
}

const TABS: readonly Tab[] = [
  {
    id: 'product',
    title: 'Product',
    groups: [{ group: byKey('footer.product'), wide: true }, { group: byKey('footer.useCases') }, { group: byKey('footer.integrations') }],
  },
  {
    id: 'compare',
    title: 'Compare & industries',
    groups: [{ group: byKey('nav.compare'), wide: true }, { group: byKey('footer.industries'), wide: true }],
  },
  {
    id: 'resources',
    title: 'Resources',
    groups: [{ group: byKey('footer.learn'), wide: true }, { group: byKey('footer.support') }, { group: byKey('footer.developers') }],
  },
  {
    id: 'company',
    title: 'Company & trust',
    groups: [{ group: byKey('footer.company'), wide: true }, { group: byKey('footer.trust'), wide: true }],
  },
];

const POPULAR = [
  ['Pricing', '/pricing', Tag],
  ['Book a Demo', '/demo', CalendarCheck],
  ['Features', '/features', Sparkles],
  ['All Integrations', '/integrations', Plug],
  ['All Comparisons', '/compare', GitCompare],
  ['Help Center', '/help', LifeBuoy],
] as const;

/** Lower-cases and drops punctuation, so "text back" finds "SMS Text-Back". Keeps non-Latin letters. */
const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const SOCIAL_LINKS: readonly LinkItem[] = [
  ['LinkedIn', 'https://www.linkedin.com/in/ali-moradi-741346339'],
  ['Instagram', 'https://www.instagram.com/vireek.ai/'],
  ['Facebook', 'https://www.facebook.com/profile.php?id=61591755299005'],
  ['TikTok', 'https://www.tiktok.com/@ai_vireek?lang=en'],
  ['Reddit', 'https://www.reddit.com/user/Livid_Upstairs5570/'],
];

const CONTAINER = 'relative mx-auto max-w-7xl px-6';
const TEXT_LINK = 'focus-ring rounded text-text-secondary transition-colors hover:text-text-primary';
const BUTTON =
  'focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-interactive duration-base ease-out-expo motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0';
const CHIP =
  'focus-ring group/chip inline-flex min-h-touch items-center gap-1.5 rounded-full border border-border bg-bg-secondary px-3.5 text-text-secondary transition-interactive duration-base ease-out-expo hover:border-accent/60 hover:bg-accent/10 hover:text-text-primary motion-safe:hover:-translate-y-0.5';

/* ------------------------------------------------------------------ */
/*  Cursor spotlight: writes CSS variables directly, so moving the     */
/*  mouse never re-renders React. One update per animation frame.      */
/* ------------------------------------------------------------------ */

const spotlightMask = (size: number) => {
  const gradient = `radial-gradient(${size}px circle at var(--mx, -999px) var(--my, -999px), #000, transparent 70%)`;
  return { maskImage: gradient, WebkitMaskImage: gradient };
};

function useSpotlight() {
  const rootRef = useRef<HTMLElement>(null);
  const frame = useRef(0);

  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      rootRef.current?.querySelectorAll<HTMLElement>('[data-spotlight]').forEach((el) => {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${clientX - rect.left}px`);
        el.style.setProperty('--my', `${clientY - rect.top}px`);
      });
    });
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return { rootRef, onPointerMove };
}

/* ------------------------------------------------------------------ */
/*  Media query + scroll reveal                                        */
/* ------------------------------------------------------------------ */

const DESKTOP_QUERY = '(min-width: 768px)';

const subscribeDesktop = (onChange: () => void) => {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

const useIsDesktop = () =>
  useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );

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
/*  Link group: animated accordion on mobile, always open from md up.  */
/*  A single highlight glides between links on hover and focus.        */
/*  Links stay in the DOM when collapsed, so crawlers still see them.  */
/* ------------------------------------------------------------------ */

function LinkGroup({ group, compact = false, wide = false }: { group: Group; compact?: boolean; wide?: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const panelId = useId();
  const highlightRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const title = t(group.key, { defaultValue: group.title });

  const moveHighlight = (target: EventTarget) => {
    const box = highlightRef.current;
    const link = (target as HTMLElement).closest('a');
    if (!box || !link) return;
    // First appearance fades in place; after that it glides.
    box.style.transitionProperty = box.style.opacity === '1' ? 'transform, width, height, opacity' : 'opacity';
    box.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
    box.style.width = `${link.offsetWidth}px`;
    box.style.height = `${link.offsetHeight}px`;
    box.style.opacity = '1';
  };

  const hideHighlight = () => {
    if (highlightRef.current) highlightRef.current.style.opacity = '0';
  };

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) hideHighlight();
  };

  return (
    <div className={`group/links border-b border-border md:border-0 ${wide ? 'md:col-span-2' : ''}`}>
      <h3 className={`font-semibold text-text-primary ${compact ? 'text-xs' : 'text-sm'}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="focus-ring flex min-h-touch w-full items-center justify-between rounded py-2 text-start md:hidden"
        >
          {title}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180 text-accent' : 'text-graphic-muted'}`}
            aria-hidden="true"
          />
        </button>
        <span className="hidden md:inline-flex md:flex-col md:gap-2">
          {title}
          <span
            aria-hidden="true"
            className="h-0.5 w-5 rounded-full bg-accent opacity-40 transition-all duration-300 group-focus-within/links:w-full group-focus-within/links:opacity-100 group-hover/links:w-full group-hover/links:opacity-100 motion-reduce:transition-none"
          />
        </span>
      </h3>

      <div
        id={panelId}
        className={`grid transition-[grid-template-rows,visibility] duration-slow ease-out-expo md:grid-rows-[1fr] md:[visibility:inherit] ${
          open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
        }`}
      >
        <div
          className="relative min-h-0 overflow-hidden md:overflow-visible"
          onPointerOver={(e) => e.pointerType === 'mouse' && moveHighlight(e.target)}
          onPointerLeave={hideHighlight}
          onFocus={(e) => moveHighlight(e.target)}
          onBlur={handleBlur}
        >
          <span
            ref={highlightRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute left-0 top-0 rounded-lg border border-accent/30 bg-accent/10 duration-slow ease-out-expo motion-reduce:!transition-none"
          />
          <ul className={`pb-3 md:mt-3 md:pb-0 ${compact ? 'text-xs' : 'text-note'} ${wide ? 'md:columns-2 md:gap-x-6' : ''}`}>
            {group.links.map(([label, href]) => {
              const current = pathname === href;
              return (
                <li key={href} className="break-inside-avoid">
                  <Link
                    to={href}
                    aria-current={current ? 'page' : undefined}
                    className={`focus-ring group/link -mx-2 inline-flex items-center gap-1 rounded-lg px-2 py-2 transition-colors duration-200 hover:text-text-primary ${
                      current ? 'font-semibold text-accent' : 'text-text-secondary'
                    } ${compact ? 'md:py-1' : 'md:py-1.5'}`}
                  >
                    <span>{t(`footerLinks.${href}`, { defaultValue: label })}</span>
                    <ArrowUpRight
                      className="h-3 w-3 shrink-0 -translate-x-1 text-accent opacity-0 transition-all duration-200 group-hover/link:translate-x-0 group-hover/link:opacity-100 group-focus-visible/link:translate-x-0 group-focus-visible/link:opacity-100 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Link finder: instant search, popular links, tabs.                  */
/*  Every link stays in the DOM; tabs and search only change display.  */
/* ------------------------------------------------------------------ */

function LinkFinder() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [query, setQuery] = useState('');
  const tabForPath = () => TABS.find((tab) => tab.groups.some(({ group }) => group.links.some(([, href]) => href === pathname)))?.id;
  const [active, setActive] = useState(() => tabForPath() ?? TABS[0].id);

  const label = (text: string, href: string) => t(`footerLinks.${href}`, { defaultValue: text });

  // Follow the route: open the matching tab and clear the previous search.
  useEffect(() => {
    setQuery('');
    const next = tabForPath();
    if (next) setActive(next);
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
    return [...ALL_GROUPS, ...LEGAL_GROUPS]
      .flatMap((group) => {
        const groupTitle = t(group.key, { defaultValue: group.title });
        return group.links.map(([text, href]) => {
          const name = label(text, href);
          const names = [normalize(name), normalize(text)];
          const score = names.some((n) => n.startsWith(needle))
            ? 0
            : names.some((n) => n.includes(needle))
              ? 1
              : normalize(href + group.title + groupTitle).includes(needle)
                ? 2
                : -1;
          return { name, href, groupTitle, score };
        });
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => a.score - b.score);
  }, [needle, t]);

  const focusResult = (index: number) => resultsRef.current?.querySelectorAll('a')[index]?.focus();

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') setQuery('');
    if (e.key === 'Enter' && results[0]) navigate(results[0].href);
    if (e.key === 'ArrowDown' && results.length) {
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

  const onTabKey = (e: KeyboardEvent, index: number) => {
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = forward === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';
    let next: number;
    if (e.key === forward) next = (index + 1) % TABS.length;
    else if (e.key === backward) next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    setActive(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      {/* Search */}
      <div role="search" className="relative">
        <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-graphic-muted" aria-hidden="true" />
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
          className="focus-ring h-14 w-full rounded-2xl border border-border bg-bg-secondary pe-14 ps-12 text-base text-text-primary shadow-card transition-interactive duration-base placeholder:text-text-placeholder hover:border-accent/50 dark:shadow-card-dark"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label={t('footer.searchClear', { defaultValue: 'Clear search' })}
            className="focus-ring absolute end-2 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-text-secondary hover:bg-accent/10 hover:text-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <kbd aria-hidden="true" className="absolute end-4 top-1/2 hidden -translate-y-1/2 rounded-md border border-border px-2 py-0.5 font-mono text-xs text-text-secondary md:block">
            /
          </kbd>
        )}
      </div>

      <p aria-live="polite" className="sr-only">
        {needle ? t('footer.searchCount', { defaultValue: '{{total}} results', total: results.length }) : ''}
      </p>

      {/* Results */}
      <div id={`${id}-results`} className={needle ? 'md:min-h-[24rem]' : 'hidden'}>
        {results.length > 0 ? (
          <ul ref={resultsRef} onKeyDown={onResultKey} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((item) => (
              <li key={item.href}>
                <Link
                  to={item.href}
                  className="focus-ring group/result flex min-h-touch items-center justify-between gap-3 rounded-xl border border-border bg-bg-secondary px-4 py-2.5 transition-interactive duration-base hover:border-accent/60 hover:bg-accent/10 focus-visible:border-accent/60"
                >
                  <span>
                    <span className="block text-sm font-medium text-text-primary">{item.name}</span>
                    <span className="block text-xs text-text-secondary">{item.groupTitle}</span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-accent opacity-40 group-hover/result:opacity-100" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-text-secondary">
            {t('footer.searchEmpty', { defaultValue: 'No page matches that. Try another word.' })}
          </p>
        )}
      </div>

      <div className={needle ? 'hidden' : 'flex flex-col gap-6'}>
        {/* Popular */}
        <ul aria-label={t('footer.popular', { defaultValue: 'Popular pages' })} className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
          {POPULAR.map(([text, href, Icon]) => (
            <li key={href}>
              <Link
                to={href}
                className="focus-ring group/popular flex h-full min-h-touch items-center gap-2.5 rounded-xl border border-border bg-bg-secondary p-3 text-sm font-semibold text-text-primary transition-interactive duration-base ease-out-expo hover:border-accent/60 hover:shadow-card-hover motion-safe:hover:-translate-y-0.5 dark:hover:shadow-card-hover-dark"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent transition-interactive duration-base group-hover/popular:bg-accent group-hover/popular:text-on-accent">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {label(text, href)}
              </Link>
            </li>
          ))}
        </ul>

        {/* Tabs */}
        <div>
          <div role="tablist" aria-label={t('footer.categories', { defaultValue: 'Page categories' })} className="hidden gap-1 border-b border-border md:flex">
            {TABS.map((tab, index) => {
              const selected = tab.id === active;
              return (
                <button
                  key={tab.id}
                  ref={(el) => (tabRefs.current[index] = el)}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`${id}-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(tab.id)}
                  onKeyDown={(e) => onTabKey(e, index)}
                  className={`focus-ring relative rounded-t-lg px-4 py-3 text-sm font-semibold transition-interactive duration-base after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent after:transition-transform after:duration-slow after:ease-out-expo ${
                    selected ? 'text-text-primary after:scale-x-100' : 'text-text-secondary after:scale-x-0 hover:bg-accent/10 hover:text-text-primary'
                  }`}
                >
                  {t(`footer.tabs.${tab.id}`, { defaultValue: tab.title })}
                </button>
              );
            })}
          </div>

          {/* Panels share one grid cell on desktop, so switching tabs never shifts the page. */}
          <div className="md:grid md:pt-6">
            {TABS.map((tab) => (
              <div
                key={tab.id}
                id={`${id}-panel-${tab.id}`}
                role={isDesktop ? 'tabpanel' : undefined}
                aria-labelledby={isDesktop ? `${id}-tab-${tab.id}` : undefined}
                className={`md:grid md:grid-cols-4 md:content-start md:gap-x-6 md:gap-y-8 md:transition-[opacity,transform,visibility] md:duration-slow md:ease-out-expo md:[grid-area:1/1] ${
                  tab.id === active ? 'md:visible md:translate-y-0 md:opacity-100' : 'md:invisible md:translate-y-2 md:opacity-0'
                }`}
              >
                {tab.groups.map(({ group, wide }) => (
                  <LinkGroup key={group.key} group={group} wide={wide} />
                ))}
              </div>
            ))}
          </div>
        </div>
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
      if (error && error.code !== '23505') throw error;
      succeed();
    } catch {
      fail(t('footer.genericError', { defaultValue: 'Something went wrong. Please try again.' }));
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-bg-secondary p-6 transition-colors duration-300 focus-within:border-accent/60 hover:border-accent/40 md:p-8 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
      <div>
        <h3 className="text-base font-semibold text-text-primary">{t('footer.newsletterTitle')}</h3>
        <p className="mt-1 text-sm text-text-secondary">{t('footer.newsletterSubtitle')}</p>
        <p className="mt-1 text-xs text-text-muted">
          {t('footer.newsletterConsent', { defaultValue: 'By subscribing you agree to receive our emails. Unsubscribe anytime' })} ·{' '}
          <Link to="/privacy" className="focus-ring rounded underline underline-offset-2">
            {t('footerLinks./privacy', { defaultValue: 'Privacy' })}
          </Link>
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="w-full lg:max-w-md">
        <div className="flex flex-col gap-2 sm:flex-row">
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
            className={`focus-ring h-11 w-full min-w-0 rounded-control border bg-bg-primary px-3.5 text-base text-text-primary transition-colors placeholder:text-text-placeholder disabled:opacity-60 sm:flex-1 sm:text-sm ${
              state === 'error' ? 'border-danger' : 'border-border hover:border-accent/50'
            }`}
          />
          <button type="submit" disabled={busy} className={`${BUTTON} shrink-0 bg-accent text-on-accent hover:brightness-110 disabled:opacity-80`}>
            {state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {state === 'success' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            {state === 'loading'
              ? t('footer.subscribing', { defaultValue: 'Subscribing…' })
              : state === 'success'
                ? t('footer.subscribed', { defaultValue: 'Subscribed' })
                : t('footer.newsletterButton')}
          </button>
        </div>

        {/* Honeypot: hidden from people and assistive tech */}
        <div aria-hidden="true" className="sr-only">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
        </div>

        <p
          id={statusId}
          aria-live="polite"
          className={`mt-2 min-h-[1.25rem] text-xs font-medium ${state === 'error' ? 'text-danger' : 'text-success'}`}
        >
          {message}
        </p>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Small pieces                                                       */
/* ------------------------------------------------------------------ */

function CopyEmail() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the mailto link next to this still works.
    }
  };

  const Icon = copied ? Check : Copy;

  return (
    <div className="flex items-center gap-1">
      <a href={`mailto:${EMAIL}`} className={`${TEXT_LINK} text-note font-medium`}>
        {EMAIL}
      </a>
      <button
        type="button"
        onClick={copy}
        aria-label={t('footer.copyEmail', { defaultValue: 'Copy email address' })}
        className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-accent/10 hover:text-accent"
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? t('footer.copied', { defaultValue: 'Copied' }) : ''}
      </span>
    </div>
  );
}

function BottomButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={CHIP}>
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
  const { rootRef, onPointerMove } = useSpotlight();
  // The homepage already ends with its own final call to action.
  const showCta = pathname !== '/';
  const showEndorsement = getEndorsementLineForPath(pathname) !== null;

  return (
    <footer
      ref={rootRef}
      onPointerMove={onPointerMove}
      className="group/footer relative isolate overflow-clip border-t border-border bg-bg-tertiary"
    >
      {/* Accent hairline and cursor glow, both built from the brand accent */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent" />
      <div
        data-spotlight
        aria-hidden="true"
        style={spotlightMask(480)}
        className="pointer-events-none absolute inset-0 -z-10 bg-accent opacity-0 transition-opacity duration-500 group-hover/footer:opacity-[0.07] motion-reduce:hidden"
      />

      {/* Call to action */}
      {showCta && (
        <div className="bg-gradient-aurora relative border-b border-border">
          <div className={`${CONTAINER} flex flex-col gap-6 py-12 md:flex-row md:items-center md:justify-between md:py-16`}>
            <div>
              <h2 className="font-display text-display-lg text-text-primary">
                {t('footer.ctaTitle', { defaultValue: 'Ready to answer every call?' })}
              </h2>
              <p className="mt-2 text-base text-text-secondary">
                {t('footer.ctaSubtitle', { defaultValue: 'Sarah works 24/7, so you never lose a job to voicemail.' })}
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
              <Link to="/signup" className={`${BUTTON} group/cta bg-accent text-on-accent hover:shadow-lg hover:brightness-110`}>
                {t('footer.ctaButton', { defaultValue: 'Start free' })}
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover/cta:translate-x-1 rtl:group-hover/cta:-translate-x-1"
                  aria-hidden="true"
                />
              </Link>
              <a href={SARAH_PHONE} className={`${BUTTON} border border-border bg-bg-secondary text-text-primary hover:border-accent/60 hover:bg-accent/10`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Brand + link finder */}
      <div className={`${CONTAINER} grid gap-10 py-14 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-12`}>
        <div className="flex max-w-xs flex-col items-start gap-4">
          <Logo variant="wordmark" size={30} />
          <p className="text-note leading-relaxed text-text-secondary">
            {t('footer.tagline', { defaultValue: 'An AI voice receptionist for home-service businesses.' })}
          </p>
          <CopyEmail />
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher variant="footer" className="border border-border bg-bg-secondary !text-xs" />
            <CurrencySwitcher className="max-w-[11rem] !rounded-lg !px-2.5 !py-1.5 !text-xs" />
          </div>
          <AppInstallCta variant="compact" />
        </div>

        <Reveal>
          <nav aria-label="Footer">
            <LinkFinder />
          </nav>
        </Reveal>
      </div>

      <div className={CONTAINER}>
        <Reveal className="py-6">
          <FooterNewsletter />
        </Reveal>

        <nav aria-label="Legal" className="grid gap-x-6 border-t border-border py-10 md:grid-cols-3 md:gap-y-8 lg:grid-cols-5">
          {LEGAL_GROUPS.map((group) => (
            <LinkGroup key={group.key} group={group} compact />
          ))}
        </nav>

        {/* Utility bar */}
        <div className="flex flex-col gap-5 border-t border-border py-8 text-xs text-text-secondary">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <ul className="flex flex-wrap gap-2">
              <li>
                <Link to="/sitemap" className={CHIP}>
                  {t('footerLinks./sitemap', { defaultValue: 'Sitemap' })}
                </Link>
              </li>
              <li>
                <BottomButton onClick={() => window.dispatchEvent(new Event('vireek:open-consent'))}>
                  {t('footer.cookiePreferences', { defaultValue: 'Cookie Preferences' })}
                </BottomButton>
              </li>
              <li>
                <BottomButton onClick={openAccessibilityCenter}>
                  {t('footer.accessibilityPreferences', { defaultValue: 'Accessibility Preferences' })}
                </BottomButton>
              </li>
            </ul>
            <ul className="flex flex-wrap gap-2">
              {SOCIAL_LINKS.map(([label, href]) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Vireek on ${label}`} className={CHIP}>
                    {label}
                    <ArrowUpRight
                      className="h-3 w-3 transition-transform group-hover/chip:-translate-y-0.5 group-hover/chip:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>
              © {new Date().getFullYear()} Vireek. {t('footer.rightsReserved')}
            </p>
            <p className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-graphic-muted" aria-hidden="true" />
              {t('footer.securePayments', { defaultValue: 'Secure payments powered by Stripe' })}
            </p>
            <button type="button" onClick={scrollToTop} className={`${CHIP} self-start sm:self-auto`}>
              {t('footer.backToTop', { defaultValue: 'Back to top' })}
              <ArrowUp className="h-3.5 w-3.5 transition-transform group-hover/chip:-translate-y-0.5" aria-hidden="true" />
            </button>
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
        </div>
      </div>

      {/* Oversized brand wordmark that lights up under the cursor */}
      <div aria-hidden="true" dir="ltr" className="pointer-events-none relative mx-auto max-w-7xl select-none px-6 pb-6">
        <div className="text-text-primary opacity-[0.05]">
          <Logo variant="wordmark" tone="mono" size={240} decorative className="!h-auto !w-full" />
        </div>
        <div
          data-spotlight
          style={spotlightMask(260)}
          className="absolute inset-0 px-6 pb-6 text-accent opacity-0 transition-opacity duration-500 group-hover/footer:opacity-60 motion-reduce:hidden"
        >
          <Logo variant="wordmark" tone="mono" size={240} decorative className="!h-auto !w-full" />
        </div>
      </div>
    </footer>
  );
}
