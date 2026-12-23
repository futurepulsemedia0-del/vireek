import { PRICING_PLANS, COMPARE_VALUES, type PlanId } from '@/lib/pricing';
import { FEATURE_MIN_PLAN, PLAN_LIMITS, tierRank, type FeatureKey } from '@/lib/planLimits';

export type CompareValue = string | boolean;
export interface CompareGroup {
  title: string;
  rows: { label: string; values: Record<PlanId, CompareValue> }[];
}

const byPlan = (fn: (id: PlanId) => CompareValue) =>
  Object.fromEntries(PRICING_PLANS.map((p) => [p.id, fn(p.id)])) as Record<PlanId, CompareValue>;

/** Availability comes from the server entitlement table, so this page cannot drift from enforcement. */
const feature = (label: string, key: FeatureKey) => ({
  label,
  values: byPlan((id) => tierRank(id) >= tierRank(FEATURE_MIN_PLAN[key])),
});
const fromPlan = (label: string, pick: (p: (typeof PRICING_PLANS)[number]) => CompareValue) => ({
  label,
  values: byPlan((id) => pick(PRICING_PLANS.find((p) => p.id === id)!)),
});
const listed = (label: string, key: 'crm' | 'support') => ({
  label,
  values: byPlan((id) => COMPARE_VALUES[key]?.[id] ?? false),
});

export const COMPARE_GROUPS: CompareGroup[] = [
  {
    title: 'Usage',
    rows: [
      fromPlan('Voice minutes per month', (p) => p.minutes.replace(' min', '')),
      fromPlan('Extra minutes', (p) => p.overage?.replace(' after', '') ?? false),
      fromPlan('Team seats', (p) => p.seats.replace(/ seats?/, '')),
      fromPlan('Locations', (p) => p.locations.replace(/ locations?/, '')),
      { label: 'Phone numbers', values: byPlan((id) => String(PLAN_LIMITS[id].phoneNumbers ?? 'Custom')) },
    ],
  },
  {
    title: 'Calls and dispatch',
    rows: [
      { label: '24/7 AI call answering', values: byPlan(() => true) },
      feature('Emergency detection with SMS alert', 'emergencyDetectionSms'),
      feature('Warm transfer to on-call staff', 'warmTransfer'),
      feature('Live emergency dispatch', 'emergencyLiveDispatch'),
      feature('Custom after-hours routing', 'afterHoursRouting'),
      feature('Outbound calling campaigns', 'outboundCalling'),
    ],
  },
  {
    title: 'Run the business',
    rows: [
      feature('Dispatch and technician boards', 'dispatchBoard'),
      feature('Price book', 'priceBook'),
      feature('Service agreements and memberships', 'agreements'),
      feature('Automated review requests', 'reviewRequests'),
      feature('Inventory and parts', 'inventory'),
      feature('Multi-location overview', 'multiLocation'),
      feature('Advanced call analytics', 'advancedAnalytics'),
      feature('Role-based team access', 'roleBasedAccess'),
      feature('Custom branding', 'whiteLabel'),
    ],
  },
  {
    title: 'Integrations and data',
    rows: [
      listed('CRM integrations', 'crm'),
      feature('QuickBooks and Xero sync', 'accountingSync'),
      feature('Payroll connectors', 'payrollConnectors'),
      feature('BI export', 'biExport'),
      feature('Basic webhooks', 'basicWebhooks'),
      feature('Full API access', 'fullApi'),
    ],
  },
  {
    title: 'Security and support',
    rows: [
      feature('Single sign-on (SSO)', 'sso'),
      feature('Audit logs', 'auditLogs'),
      feature('Franchise governance', 'franchise'),
      feature('Custom voice', 'customVoice'),
      listed('Support', 'support'),
    ],
  },
];
