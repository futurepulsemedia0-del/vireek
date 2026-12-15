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
/*  Accordion rows (all screen sizes)                                  */
/* ------------------------------------------------------------------ */

const ALL_GROUPS: readonly Group[] = COLUMNS.flat();
const byKey = (key: string) => ALL_GROUPS.find((g) => g.key === key)!;

interface Row {
  key: string;
  title: string;
  sections: readonly Group[];
}

const ROWS: readonly Row[] = [
  ...[
    'footer.product',
    'footer.useCases',
    'footer.industries',
    'nav.compare',
    'footer.integrations',
    'footer.developers',
    'footer.learn',
    'footer.support',
    'footer.company',
    'footer.trust',
  ].map((key) => {
    const group = byKey(key);
    return { key, title: group.title, sections: [group] };
  }),
  { key: 'footer.legal', title: 'Terms & policies', sections: LEGAL_GROUPS },
];

/** Lower-cases and drops punctuation, so "text back" finds "SMS Text-Back". Keeps non-Latin letters. */
const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Official brand glyphs (24x24), drawn in the current text color. */
const SOCIAL_LINKS = [
  {
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/ali-moradi-741346339',
    icon: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
  {
    label: 'Instagram',
    href: 'https://www.instagram.com/vireek.ai/',
    icon: 'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z',
  },
  {
    label: 'Facebook',
    href: 'https://www.facebook.com/profile.php?id=61591755299005',
    icon: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
  },
  {
    label: 'TikTok',
    href: 'https://www.tiktok.com/@ai_vireek?lang=en',
    icon: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  },
  {
    label: 'Reddit',
    href: 'https://www.reddit.com/user/Livid_Upstairs5570/',
    icon: 'M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z',
  },
] as const;

const CONTAINER = 'relative mx-auto max-w-7xl px-6';
const TEXT_LINK = 'focus-ring rounded text-text-secondary transition-colors hover:text-text-primary';
const BUTTON =
  'focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-interactive duration-base ease-out-expo motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0';
/** Muted by default, turns bright on hover and keyboard focus. */
const QUIET = 'focus-ring rounded text-text-secondary transition-colors duration-200 hover:text-text-primary focus-visible:text-text-primary';
const UTILITY = `${QUIET} inline-flex min-h-touch items-center`;
const ICON_LINK = `${QUIET} inline-flex h-11 w-11 items-center justify-center`;
/** Shared two-column grid, so every section starts on the same line. */
const ROW = 'grid gap-8 xl:grid-cols-[16rem_minmax(0,1fr)] xl:gap-12';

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
/* ------------------------------------------------------------------ */

/** Hovering or keyboard-focusing one item softens its siblings. */
const DIM_ROWS =
  '[@media(hover:hover)]:[&:has(>li>h3>button:hover)>li>h3>button:not(:hover):not([aria-expanded=true])]:opacity-50 [&:has(>li>h3>button:focus-visible)>li>h3>button:not(:focus-visible):not([aria-expanded=true])]:opacity-50';
const DIM_LINKS =
  '[@media(hover:hover)]:[&:has(a:hover)_a:not(:hover)]:opacity-50 [&:has(a:focus-visible)_a:not(:focus-visible)]:opacity-50';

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

function AccordionRow({ row, open, onToggle }: { row: Row; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const panelId = useId();
  const contentRef = useUntilFound(open, onToggle);

  const links = (section: Group) =>
    section.links.map(([label, href]) => {
      const current = pathname === href;
      return (
        <li key={href} className="flex min-h-[3rem] items-center border-b border-border last:border-b-0 md:min-h-[4rem]">
          <Link
            to={href}
            aria-current={current ? 'page' : undefined}
            className={`focus-ring group/link pointer-events-auto inline-flex items-center gap-1.5 rounded py-2 text-base transition-[color,opacity] duration-200 hover:text-text-primary focus-visible:text-text-primary ${
              current ? 'font-medium text-text-primary' : 'text-text-secondary'
            }`}
          >
            {t(`footerLinks.${href}`, { defaultValue: label })}
            <ArrowUpRight
              className="h-3.5 w-3.5 shrink-0 opacity-60 transition-[opacity,transform] duration-200 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5 group-hover/link:opacity-100 motion-reduce:transform-none motion-reduce:transition-none rtl:-scale-x-100"
              aria-hidden="true"
            />
          </Link>
        </li>
      );
    });

  return (
    <li data-accordion-row className="border-b border-border md:min-h-[4rem]">
      <h3>
        <button
          type="button"
          data-accordion-header
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className={`focus-ring flex h-14 w-full items-center justify-between gap-4 rounded text-start text-base font-medium transition-[color,opacity] duration-base hover:text-text-primary focus-visible:text-text-primary md:h-16 ${
            open ? 'text-text-primary' : 'text-text-secondary'
          }`}
        >
          {t(row.key, { defaultValue: row.title })}
          <ChevronDown
            className={`h-5 w-5 shrink-0 transition-transform duration-slow ease-out-expo motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </button>
      </h3>

      {/* From md up the links sit beside the title, in the second half of the row */}
      <div
        id={panelId}
        className={`pointer-events-none grid transition-[grid-template-rows,opacity] duration-slow ease-out-expo motion-reduce:transition-none md:-mt-16 md:ms-[50%] ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div ref={contentRef} className="px-1.5 pe-10 [&[hidden=until-found]]:!block [&[hidden=until-found]]:[content-visibility:hidden]">
            {row.sections.map((section) => (
              <div key={section.key} className="border-b border-border last:border-b-0">
                {row.sections.length > 1 && (
                  <h4 className="pt-6 text-xs font-semibold text-text-primary">{t(section.key, { defaultValue: section.title })}</h4>
                )}
                <ul className={DIM_LINKS}>{links(section)}</ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/*  Link finder: instant search and accordion.                                */
/*  Every link stays in the DOM; the accordion and search only change display.  */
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

  const label = (text: string, href: string) => t(`footerLinks.${href}`, { defaultValue: text });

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
      <div className="flex flex-col items-start gap-6">
        <Logo variant="wordmark" size={30} />
          <div role="search" className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-graphic-muted" aria-hidden="true" />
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
              className="focus-ring h-11 w-full rounded-full border border-border bg-transparent pe-11 ps-10 text-base text-text-primary transition-colors placeholder:text-text-placeholder hover:border-accent/50 md:text-sm"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label={t('footer.searchClear', { defaultValue: 'Clear search' })}
                className="focus-ring absolute end-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-text-secondary hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd aria-hidden="true" className="absolute end-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-border px-2 py-0.5 font-mono text-xs text-text-secondary md:block">
                /
              </kbd>
            )}
          </div>
      </div>

      <div className="min-w-0">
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

      <ul onKeyDown={onListKey} className={needle ? 'hidden' : `${DIM_ROWS} border-t border-border`}>
        {ROWS.map((row) => (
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
      if (error && error.code !== '23505') throw error;
      succeed();
    } catch {
      fail(t('footer.genericError', { defaultValue: 'Something went wrong. Please try again.' }));
    }
  };

  return (
    <div className={`${ROW} py-10`}>
      <h3 className="text-sm font-medium text-text-primary">{t('footer.newsletterTitle')}</h3>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-10">
      <div>
        <p className="text-sm text-text-secondary">{t('footer.newsletterSubtitle')}</p>
        <p className="mt-2 text-xs text-text-muted">
          {t('footer.newsletterConsent', { defaultValue: 'By subscribing you agree to receive our emails. Unsubscribe anytime' })} ·{' '}
          <Link to="/privacy" className="focus-ring rounded underline underline-offset-2">
            {t('footerLinks./privacy', { defaultValue: 'Privacy' })}
          </Link>
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="w-full">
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
    <div className="flex items-center">
      <a href={`mailto:${EMAIL}`} className={`${UTILITY} gap-2.5 text-sm`}>
        <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
        {EMAIL}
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
    <footer className="relative isolate overflow-clip border-t border-border bg-bg-tertiary">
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

      {/* Logo + search | accordion */}
      <Reveal>
        <nav aria-label="Footer" className={`${CONTAINER} pb-4 pt-14`}>
          <LinkFinder />
        </nav>
      </Reveal>

      <div className={CONTAINER}>
        <Reveal>
          <FooterNewsletter />
        </Reveal>

        {/* Social and contact | mission | log in */}
        <div className={`${ROW} border-t border-border py-12`}>
          <div className="flex flex-col items-start gap-3">
            <p className="text-xs text-text-secondary">
              © {new Date().getFullYear()} Vireek. {t('footer.rightsReserved')}
            </p>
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
          <div className="grid content-start gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="max-w-md">
              <h2 className="text-base font-medium text-text-primary">{t('footer.missionTitle', { defaultValue: 'Every call, answered.' })}</h2>
              <p className="mt-1 text-base leading-relaxed text-text-secondary">
                {t('footer.mission', {
                  defaultValue:
                    'Vireek is an AI voice receptionist for home-service businesses. It answers, qualifies leads and escalates urgent jobs, day or night.',
                })}
              </p>
            </div>
            <div>
              <h2 className="text-base font-medium text-text-primary">{t('footerLinks./login', { defaultValue: 'Log In' })}</h2>
              <ul className="mt-1">
                {(
                  [
                    ['footer.dashboard', 'Vireek dashboard', '/login'],
                    ['footer.ctaButton', 'Start free', '/signup'],
                  ] as const
                ).map(([key, label, href]) => (
                  <li key={href}>
                    <Link to={href} className={`${UTILITY} gap-1.5 text-base`}>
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
        <div className="flex flex-col gap-3 border-t border-border py-6 text-xs text-text-secondary">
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
                <CreditCard className="h-4 w-4 text-graphic-muted" aria-hidden="true" />
                {t('footer.securePayments', { defaultValue: 'Secure payments powered by Stripe' })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* 32px pill, 44px touch target */}
              <span className="relative inline-flex before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-1.5 before:rounded-lg before:border before:border-border">
                <CurrencySwitcher className="relative h-11 max-w-[10.5rem] !rounded-lg !border-0 !bg-transparent !px-2 !py-0 !font-medium !text-text-secondary md:!text-xs [&>option]:bg-bg-secondary" />
              </span>
              <AppInstallCta
                variant="compact"
                className="[&_a]:!h-8 [&_a]:!rounded-lg [&_a]:!px-2.5 [&_a]:!text-xs [&_button]:relative [&_button]:!h-8 [&_button]:!min-h-0 [&_button]:!rounded-lg [&_button]:!px-2.5 [&_button]:!text-xs [&_button]:after:absolute [&_button]:after:inset-x-0 [&_button]:after:-inset-y-1.5 [&_button]:after:content-[''] [&_a]:relative [&_a]:after:absolute [&_a]:after:inset-x-0 [&_a]:after:-inset-y-1.5 [&_a]:after:content-[''] [&_svg]:!h-3.5 [&_svg]:!w-3.5"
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
        </div>
      </div>
    </footer>
  );
}
