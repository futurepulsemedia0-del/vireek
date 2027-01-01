import { BookOpen, Briefcase, Layers, Scale, Sparkles, Tag, type LucideIcon } from 'lucide-react';
import type { NavGlyphName, NavTone } from '@/lib/navGlyphs';
import { INDUSTRIES } from '@/lib/industries';
import { SARAH_PHONE } from '@/lib/site';

export interface MegaLink {
  label: string;
  href: string;
  description?: string;
  /** Sub-menu icon (see src/lib/navGlyphs.ts). Drawn by <NavGlyph>, identical on desktop and mobile. */
  glyph: NavGlyphName;
  /** Palette family of the icon tile. */
  tone: NavTone;
}

export interface MegaGroup {
  title: string;
  links: MegaLink[];
  /** Dense rows (label only) — used for long lists such as industries and competitors. */
  compact?: boolean;
}

export interface MegaFeatured {
  eyebrow: string;
  title: string;
  description: string;
  cta: { label: string; href: string };
  glyph: NavGlyphName;
  tone: NavTone;
}

export interface MegaPanel {
  /** 1–4 groups. */
  groups: MegaGroup[];
  featured?: MegaFeatured;
  overview: { label: string; href: string };
}

export interface NavItem {
  id: string;
  href: string;
  /** Existing i18n key (every locale already has it). */
  labelKey: string;
  /** Extra path prefixes that should mark this item as the active one. */
  activePrefixes?: string[];
  /** Leading icon of the top-level rows of the mobile menu (unchanged). Sub-menu links use `glyph` instead. */
  icon?: LucideIcon;
  /** Top-level mobile row icon, drawn by <NavGlyph> so it matches the sub-menu icons. Falls back to `icon`. */
  glyph?: NavGlyphName;
  panel?: MegaPanel;
}

/** One sub-menu link. Argument order mirrors how it reads on screen: icon, colour, label, target, optional one-liner. */
const link = (glyph: NavGlyphName, tone: NavTone, label: string, href: string, description?: string): MegaLink => ({
  label,
  href,
  description,
  glyph,
  tone,
});

/** Trade -> icon + colour. Water is blue, fire is clay, power is yellow, green stays green. Unknown slugs get a neutral spark. */
const INDUSTRY_GLYPH: Record<string, readonly [NavGlyphName, NavTone]> = {
  hvac: ['hvac', 'info'],
  plumbing: ['plumbing', 'info'],
  roofing: ['roofing', 'accent'],
  electrical: ['electrical', 'warning'],
  restoration: ['restoration', 'accent'],
  locksmith: ['locksmith', 'cta'],
  'pest-control': ['pest-control', 'success'],
  'lawn-care': ['lawn-care', 'success'],
  cleaning: ['cleaning', 'cta'],
  'pool-service': ['pool-service', 'info'],
  'appliance-repair': ['appliance-repair', 'cta'],
  solar: ['solar', 'warning'],
  painting: ['painting', 'accent'],
};

const industryLink = (i: (typeof INDUSTRIES)[number]): MegaLink => {
  const [glyph, tone] = INDUSTRY_GLYPH[i.slug] ?? (['spark', 'accent'] as const);
  return link(glyph, tone, i.name, `/industries/${i.slug}`);
};

const vsFieldService = (label: string, slug: string): MegaLink => link('toolbox', 'info', label, `/compare/${slug}`);
const vsAiService = (label: string, slug: string): MegaLink => link('voice-wave', 'cta', label, `/compare/${slug}`);

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'sarah',
    href: '/features',
    labelKey: 'nav.features',
    icon: Sparkles,
    glyph: 'spark',
    panel: {
      overview: { label: 'See all features', href: '/features' },
      groups: [
        {
          title: 'What Sarah does',
          links: [
            link('lead-qualification', 'accent', 'Lead Qualification', '/features/lead-qualification', 'Screen every caller before they reach your team.'),
            link('sms-text-back', 'info', 'SMS Text-Back', '/features/sms-text-back', 'Reply to missed calls by text, instantly.'),
            link('dm-apps', 'cta', 'WhatsApp & Instagram DMs', '/features/whatsapp-instagram-dm', 'Answer customer messages in the apps they use.'),
            link('headset', 'success', 'Live Escalation', '/features/live-escalation', 'Hand urgent calls to a real person.'),
          ],
        },
        {
          title: 'See it in action',
          links: [
            link('demo-screen', 'cta', 'Get Demo', '/demo', 'A guided walkthrough for your business.'),
            link('calculator', 'accent', 'Revenue Calculator', '/calculator', 'What missed calls cost you each month.'),
            link('scales', 'info', 'AI vs Human Receptionist', '/ai-receptionist-vs-human-receptionist', 'Compare the two ways to answer calls.'),
            link('star-badge', 'warning', 'Customer Stories', '/customers', 'How other contractors use Sarah.'),
          ],
        },
      ],
      featured: {
        eyebrow: 'Live demo',
        title: 'Hear Sarah answer a real call',
        description: 'A real, live conversation — no signup required.',
        cta: { label: 'Talk to Sarah', href: SARAH_PHONE },
        glyph: 'headset',
        tone: 'cta',
      },
    },
  },
  {
    id: 'platform',
    href: '/platform',
    labelKey: 'nav.platform',
    icon: Layers,
    glyph: 'layers',
    activePrefixes: ['/integrations', '/marketplace', '/docs', '/sdks', '/sandbox', '/developers', '/security', '/trust', '/enterprise', '/onboarding-guide', '/download', '/responsible-ai'],
    panel: {
      overview: { label: 'See how it works', href: '/platform' },
      groups: [
        {
          title: 'Platform',
          links: [
            link('workflow', 'info', 'How It Works', '/platform', 'From the first ring to a booked job.'),
            link('plug', 'cta', 'Integrations', '/integrations', 'Connect the tools you already use.'),
            link('storefront', 'warning', 'Marketplace', '/marketplace', 'Extend Vireek with add-ons.'),
            link('rocket', 'accent', 'Onboarding Guide', '/onboarding-guide', 'Get set up step by step.'),
            link('demo-screen', 'info', 'Download Apps', '/download', 'Vireek for phone and computer.'),
          ],
        },
        {
          title: 'Developers',
          links: [
            link('terminal', 'cta', 'Developers', '/developers', 'API, SDK, quickstarts, status and changes.'),
            link('book-open', 'info', 'Developer Docs', '/docs', 'Endpoints and scopes for calls and leads.'),
            link('braces', 'cta', 'API Reference', '/developers/api-reference', 'OpenAPI spec, Postman collection, live playground.'),
            link('rocket', 'accent', 'Quickstarts', '/developers/quickstarts', 'Make your first API call.'),
            link('plug', 'info', 'Webhooks', '/developers/webhooks', 'Events, payloads, signatures and retries.'),
            link('terminal', 'cta', 'CLI', '/developers/cli', 'Export data and test webhooks.'),
            link('terminal', 'success', 'SDKs (Node.js & Python)', '/sdks', 'Official client libraries for Node.js and Python.'),
            link('flask', 'warning', 'Sandbox', '/sandbox', 'Test integrations with synthetic webhook payloads.'),
            link('clock-back', 'accent', 'Developer Changelog', '/developers/changelog', 'Release notes for the API, SDKs and webhooks.'),
          ],
        },
        {
          title: 'Trust & security',
          links: [
            link('shield-check', 'success', 'Security', '/security', 'Encryption, account isolation and role-based access.'),
            link('lock', 'info', 'Trust Center', '/trust', 'Data handling, sub-processors and compliance docs.'),
            link('building', 'cta', 'Enterprise', '/enterprise', 'Custom seats, locations, SLA and dedicated onboarding.'),
            link('shield-check', 'info', 'Responsible AI', '/responsible-ai', 'Our policy for using AI responsibly.'),
            link('lock', 'success', 'Security Whitepaper', '/security/whitepaper', 'How we protect your data.'),
          ],
        },
      ],
    },
  },
  {
    id: 'industries',
    href: '/industries',
    labelKey: 'nav.industries',
    icon: Briefcase,
    glyph: 'hardhat',
    panel: {
      overview: { label: 'See all industries', href: '/industries' },
      groups: [
        { title: 'Core trades', compact: true, links: INDUSTRIES.slice(0, 6).map(industryLink) },
        { title: 'More trades', compact: true, links: INDUSTRIES.slice(6).map(industryLink) },
      ],
      featured: {
        eyebrow: 'Revenue calculator',
        title: 'What do missed calls cost you?',
        description: 'Plug in your own numbers and see it in under a minute.',
        cta: { label: 'Open calculator', href: '/calculator' },
        glyph: 'calculator',
        tone: 'accent',
      },
    },
  },
  { id: 'pricing', href: '/pricing', labelKey: 'nav.pricing', icon: Tag, glyph: 'tag' },
  {
    id: 'compare',
    href: '/compare',
    labelKey: 'nav.compare',
    icon: Scale,
    glyph: 'scales',
    activePrefixes: ['/switch'],
    panel: {
      overview: { label: 'Compare all tools', href: '/compare' },
      groups: [
        {
          title: 'Field-service software',
          compact: true,
          links: [
            vsFieldService('ServiceTitan', 'servicetitan'),
            vsFieldService('Housecall Pro', 'housecall-pro'),
            vsFieldService('Jobber', 'jobber'),
            vsFieldService('FieldRoutes', 'fieldroutes'),
            vsFieldService('Service Fusion', 'service-fusion'),
            vsFieldService('Workiz', 'workiz'),
          ],
        },
        {
          title: 'AI & answering services',
          compact: true,
          links: [
            vsAiService('Answering Service', 'answering-service'),
            vsAiService('Avoca AI', 'avoca-ai'),
            vsAiService('Sameday AI', 'sameday-ai'),
            vsAiService('Smith.ai', 'smith-ai'),
            vsAiService('Podium', 'podium'),
            vsAiService('Numa', 'numa'),
            vsAiService('Goodcall', 'goodcall'),
            vsAiService('Rosie & My AI Front Desk', 'rosie-my-ai-front-desk'),
            vsAiService('Dialzara', 'dialzara'),
            vsAiService('Ruby Receptionists', 'ruby-receptionists'),
          ],
        },
        {
          title: 'Switching',
          links: [
            link('matrix', 'info', 'Full Feature Matrix', '/compare/matrix', 'Every feature, side by side.'),
            link('swap', 'cta', 'Switch Guides', '/switch', 'Move over from your current tool.'),
            link('calculator', 'accent', 'Revenue Calculator', '/calculator', 'See the cost of missed calls.'),
          ],
        },
      ],
    },
  },
  {
    id: 'resources',
    href: '/resources',
    labelKey: 'footer.resources',
    icon: BookOpen,
    glyph: 'book-open',
    activePrefixes: ['/blog', '/faq', '/customers', '/case-studies', '/academy', '/podcast', '/glossary', '/webinars', '/help', '/community', '/changelog', '/report', '/roi', '/testimonials', '/status', '/cost-index', '/insights', '/roadmap', '/about', '/careers', '/news', '/press', '/partners', '/contact'],
    panel: {
      overview: { label: 'Browse all resources', href: '/resources' },
      groups: [
        {
          title: 'Learn',
          links: [
            link('newspaper', 'accent', 'Blog', '/blog', 'Guides on missed calls, scripts and dispatch.'),
            link('microphone', 'cta', 'Podcast', '/podcast', 'Conversations with home-service owners. Coming soon.'),
            link('grad-cap', 'info', 'Academy', '/academy', 'Self-paced lessons with a completion certificate.'),
            link('glossary', 'success', 'Glossary', '/glossary', 'AI voice and trade terms in plain language.'),
            link('video', 'warning', 'Webinars & Events', '/webinars', 'A 30-minute walkthrough with live Q&A.'),
            link('tag', 'accent', 'Cost Index', '/cost-index', 'Home service repair and install prices.'),
            link('trend-up', 'info', 'Insights', '/insights', 'Home-service industry indexes.'),
          ],
        },
        {
          title: 'Proof',
          links: [
            link('star-badge', 'warning', 'Customer Stories', '/customers', 'How other contractors use Sarah.'),
            link('case-study', 'info', 'Case Studies', '/case-studies', 'Missed calls recovered and revenue saved.'),
            link('trend-up', 'success', 'Customer ROI', '/roi', 'Verified revenue recovered by real customers.'),
            link('quote', 'cta', 'Testimonials', '/testimonials', 'Illustrative examples of calls and bookings.'),
          ],
        },
        {
          title: 'Support',
          links: [
            link('lifebuoy', 'info', 'Help Center', '/help', 'Setup, billing, integrations and troubleshooting.'),
            link('faq-bubble', 'cta', 'FAQ', '/faq', 'The essentials about Vireek, answered.'),
            link('people', 'accent', 'Community', '/community', 'Talk with other home-service owners.'),
            link('release-tag', 'accent', 'Changelog', '/changelog', 'New features, improvements and security updates.'),
            link('workflow', 'info', 'Roadmap', '/roadmap', 'What we are working on.'),
            link('status-pulse', 'success', 'Status', '/status', 'Service health for calls, dashboard and alerts.'),
          ],
        },
        {
          title: 'Company',
          links: [
            link('building', 'info', 'About', '/about', 'Who we are.'),
            link('people', 'accent', 'Careers', '/careers', 'Join the team.'),
            link('newspaper', 'cta', 'News', '/news', 'Launches and announcements.'),
            link('quote', 'info', 'Press', '/press', 'Brand assets and press information.'),
            link('swap', 'success', 'Partners', '/partners', 'Affiliate, reseller and referral programs.'),
            link('headset', 'cta', 'Contact', '/contact', 'Talk to us.'),
          ],
        },
      ],
      featured: {
        eyebrow: 'Report',
        title: 'State of Home Service Calls',
        description: 'Our report on how home-service businesses handle inbound calls.',
        cta: { label: 'Read the report', href: '/report' },
        glyph: 'newspaper',
        tone: 'info',
      },
    },
  },
];

/** True when the current path belongs to this top-level item. */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return [item.href, ...(item.activePrefixes ?? [])].some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/** Internal route (client-side <Link>) vs tel:/mailto:/https: (plain <a>). */
export const isInternalHref = (href: string): boolean => href.startsWith('/');
