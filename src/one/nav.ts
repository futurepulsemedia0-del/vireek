export const GROUPS = ['customers', 'revenue', 'partners', 'trust', 'reliability', 'product', 'company'] as const;
export type GroupId = (typeof GROUPS)[number] | 'other';

const BY_GROUP: Record<(typeof GROUPS)[number], string> = {
  customers: 'console customers customer-health churn-risk churn-save renewals offboarding support-inbox assistant-gaps feedback customer-references activation pmf',
  revenue: 'margins unit-economics usage pricing-governance price-book results-plan invoice-outcomes value-scoreboard pay-controls payment-protection dispute-ratio nexus sales-pipeline win-loss growth entitlements',
  partners: 'partners partner-programmes partner-tiers partner-commissions partner-payouts mdf evidence-partners procurement-network marketplace-vetting design-partners territories packs',
  trust: 'trust-admin legal-terms data-rights privacy-requests mfa-policy abuse community-moderation content-reports rating-disputes compliance-controls compliance-policies access-review pentest-program fairness-audit transparency coi ai-incidents telemarketing-registrations',
  reliability: 'reliability web-vitals voice-observability incident-comms change-calendar release-safety telecom-providers',
  product: 'feature-flags pilots research trade-vocabulary open-voice-benchmark competitor-watch hiring sarah/studio code-quality design-system route-audit',
  company: 'founder-kpis company-kpis investor-update decision-log corporate-data-room cap-table vendor-register contract-commitments enterprise-risks contracts',
};

const GROUP_OF = new Map<string, GroupId>(
  Object.entries(BY_GROUP).flatMap(([group, slugs]) => slugs.split(' ').map((slug) => [slug, group as GroupId] as const)),
);

export const groupOf = (path: string): GroupId => GROUP_OF.get(path.slice(1)) ?? 'other';

const WORDS: Record<string, string> = { ai: 'AI', coi: 'COI', kpis: 'KPIs', mdf: 'MDF', mfa: 'MFA', pmf: 'PMF' };

/** "/company-kpis" → "Company KPIs". Product tool names stay in English, like the pages themselves. */
export function titleFor(path: string): string {
  return path
    .slice(1)
    .split(/[-/]/)
    .map((w, i) => WORDS[w] ?? (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}
