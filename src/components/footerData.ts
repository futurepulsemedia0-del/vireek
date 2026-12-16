/**
 * Footer content. Keep this file next to Footer.tsx.
 * Groups are listed in the order they appear in the accordion.
 */

export type LinkItem = readonly [label: string, href: string];

export interface Group {
  key: string;
  title: string;
  links: readonly LinkItem[];
}

export interface AccordionRowData {
  key: string;
  title: string;
  sections: readonly Group[];
}

/** Public contact address. Consider a role mailbox such as hello@ or support@. */
export const CONTACT_EMAIL = 'ali@vireek.com';

export const NAV_GROUPS: readonly Group[] = [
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
  {
    key: 'footer.company',
    title: 'Company',
    links: [
      ['About', '/about'],
      ['Manifesto', '/manifesto'],
      ['Leadership', '/leadership'],
      ['Founder', '/founder'],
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
];

export const LEGAL_GROUPS: readonly Group[] = [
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

/** One accordion row per navigation group, plus a final row for all legal pages. */
export const ACCORDION_ROWS: readonly AccordionRowData[] = [
  ...NAV_GROUPS.map((group) => ({ key: group.key, title: group.title, sections: [group] })),
  { key: 'footer.legal', title: 'Terms & policies', sections: LEGAL_GROUPS },
];

/** Official brand glyphs (24x24), drawn in the current text color. */
export const SOCIAL_LINKS = [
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
] as const;
