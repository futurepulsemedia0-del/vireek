import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle2, ChevronDown, CreditCard, Loader2, Phone } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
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

const SOCIAL_LINKS: readonly LinkItem[] = [
  ['LinkedIn', 'https://www.linkedin.com/in/ali-moradi-741346339'],
  ['Instagram', 'https://www.instagram.com/vireek.ai/'],
  ['Facebook', 'https://www.facebook.com/profile.php?id=61591755299005'],
  ['TikTok', 'https://www.tiktok.com/@ai_vireek?lang=en'],
  ['Reddit', 'https://www.reddit.com/user/Livid_Upstairs5570/'],
];

const CONTAINER = 'mx-auto max-w-7xl px-6';
const TEXT_LINK = 'focus-ring rounded text-text-secondary transition-colors hover:text-text-primary';
const BUTTON =
  'focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-interactive duration-200';

/* ------------------------------------------------------------------ */
/*  Link group: accordion on mobile, always open from md up.           */
/*  Links stay in the DOM when collapsed, so crawlers still see them.  */
/* ------------------------------------------------------------------ */

function LinkGroup({ group, compact = false }: { group: Group; compact?: boolean }) {
  const { t } = useTranslation();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const title = t(group.key, { defaultValue: group.title });
  const heading = `font-semibold text-text-primary ${compact ? 'text-xs' : 'text-sm'}`;

  return (
    <div className="border-b border-border md:border-0">
      <h3 className={heading}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="focus-ring flex min-h-touch w-full items-center justify-between rounded py-2 text-start md:hidden"
        >
          {title}
          <ChevronDown
            className={`h-4 w-4 text-graphic-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        <span className="hidden md:block">{title}</span>
      </h3>
      <ul
        id={panelId}
        className={`${open ? 'block' : 'hidden'} pb-3 md:mt-3 md:block md:pb-0 ${compact ? 'text-xs' : 'text-note'}`}
      >
        {group.links.map(([label, href]) => (
          <li key={href}>
            <Link to={href} className={`${TEXT_LINK} inline-block py-2 ${compact ? 'md:py-1' : 'md:py-1.5'}`}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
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
    if (!value) return fail('Please enter your email address.');
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return fail('Please enter a valid email address.');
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
      fail('Something went wrong. Please try again.');
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
      <div>
        <h3 className="text-base font-semibold text-text-primary">{t('footer.newsletterTitle')}</h3>
        <p className="mt-1 text-sm text-text-secondary">{t('footer.newsletterSubtitle')}</p>
        <p className="mt-1 text-xs text-text-muted">
          By subscribing you agree to receive our emails. Unsubscribe anytime ·{' '}
          <Link to="/privacy" className="focus-ring rounded underline underline-offset-2">
            Privacy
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
            aria-label="Email address"
            aria-invalid={state === 'error'}
            aria-describedby={statusId}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === 'error') {
                setState('idle');
                setMessage('');
              }
            }}
            className={`focus-ring h-11 w-full min-w-0 rounded-control border bg-bg-primary px-3.5 text-base text-text-primary placeholder:text-text-placeholder disabled:opacity-60 sm:flex-1 sm:text-sm ${
              state === 'error' ? 'border-danger' : 'border-border'
            }`}
          />
          <button type="submit" disabled={busy} className={`${BUTTON} shrink-0 bg-accent text-on-accent hover:brightness-110 disabled:opacity-80`}>
            {state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {state === 'success' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            {state === 'loading' ? 'Subscribing…' : state === 'success' ? 'Subscribed' : t('footer.newsletterButton')}
          </button>
        </div>

        {/* Honeypot: hidden from people and assistive tech */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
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
/*  Footer                                                             */
/* ------------------------------------------------------------------ */

function BottomButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={TEXT_LINK}>
      {children}
    </button>
  );
}

export function Footer() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The homepage already ends with its own final call to action.
  const showCta = pathname !== '/';
  const showEndorsement = getEndorsementLineForPath(pathname) !== null;

  return (
    <footer className="border-t border-border bg-bg-tertiary">
      {/* Call to action */}
      {showCta && (
        <div className="border-b border-border">
          <div className={`${CONTAINER} flex flex-col gap-6 py-12 md:flex-row md:items-center md:justify-between md:py-14`}>
            <div>
              <h2 className="text-3xl text-text-primary">Ready to answer every call?</h2>
              <p className="mt-2 text-base text-text-secondary">Sarah works 24/7, so you never lose a job to voicemail.</p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
              <Link to="/signup" className={`${BUTTON} bg-accent text-on-accent hover:brightness-110`}>
                Start free
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
              <a href={SARAH_PHONE} className={`${BUTTON} border border-border bg-bg-secondary text-text-primary hover:border-accent/50`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Brand + navigation */}
      <div className={`${CONTAINER} grid gap-10 py-14 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-12`}>
        <div className="flex max-w-xs flex-col items-start gap-4">
          <Logo variant="wordmark" size={30} />
          <p className="text-note leading-relaxed text-text-secondary">
            An AI voice receptionist for home-service businesses.
          </p>
          <a href={`mailto:${EMAIL}`} className={`${TEXT_LINK} text-note font-medium`}>
            {EMAIL}
          </a>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher variant="footer" className="border border-border bg-bg-secondary !text-xs" />
            <CurrencySwitcher className="!rounded-lg !px-2.5 !py-1.5 !text-xs" />
          </div>
          <AppInstallCta variant="compact" />
        </div>

        <nav aria-label="Footer" className="grid gap-x-6 md:grid-cols-3 md:gap-y-12 lg:grid-cols-5">
          {COLUMNS.map((groups) => (
            <div key={groups[0].key} className="flex flex-col md:gap-10">
              {groups.map((group) => (
                <LinkGroup key={group.key} group={group} />
              ))}
            </div>
          ))}
        </nav>
      </div>

      <div className={CONTAINER}>
        <div className="border-t border-border py-10">
          <FooterNewsletter />
        </div>

        <nav aria-label="Legal" className="grid gap-x-6 border-t border-border py-10 md:grid-cols-3 md:gap-y-8 lg:grid-cols-5">
          {LEGAL_GROUPS.map((group) => (
            <LinkGroup key={group.key} group={group} compact />
          ))}
        </nav>

        {/* Utility bar */}
        <div className="flex flex-col gap-5 border-t border-border py-8 text-xs text-text-secondary">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              <li>
                <Link to="/sitemap" className={TEXT_LINK}>Sitemap</Link>
              </li>
              <li>
                <BottomButton onClick={() => window.dispatchEvent(new Event('vireek:open-consent'))}>
                  Cookie Preferences
                </BottomButton>
              </li>
              <li>
                <BottomButton onClick={openAccessibilityCenter}>Accessibility Preferences</BottomButton>
              </li>
            </ul>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {SOCIAL_LINKS.map(([label, href]) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Vireek on ${label}`} className={TEXT_LINK}>
                    {label}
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
              Secure payments powered by Stripe
            </p>
          </div>

          {showEndorsement && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <PlatformEndorsement />
              <Link to="/legal/company" className={`${TEXT_LINK} underline-offset-2 hover:underline`}>
                Company information
              </Link>
              <EndorsementStructuredData />
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
