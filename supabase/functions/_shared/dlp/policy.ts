// supabase/functions/_shared/dlp/policy.ts
//
// Vireek DLP: policy model. Types, defaults and normalisation only. NO regex with lookbehind, NO I/O, NO imports,
// so the settings page (any browser) can import it safely. The detectors live in scanner.ts.

// ============================================================
// TYPES
// ============================================================

export type DlpCategory = 'card' | 'ssn' | 'id' | 'secret';
export type DlpType =
  | 'card'
  | 'ssn'
  | 'itin'
  | 'iban'
  | 'ca_sin'
  | 'uk_nino'
  | 'aws_access_key'
  | 'github_token'
  | 'stripe_secret'
  | 'slack_token'
  | 'google_api_key'
  | 'private_key'
  | 'jwt'
  | 'ai_api_key'
  | 'sendgrid_key'
  | 'twilio_key'
  | 'db_url_password'
  | 'generic_secret';

export type DlpSurface = 'export' | 'report' | 'ai';
export type DlpAction = 'off' | 'audit' | 'mask' | 'block';
export type DlpOutcome = 'allow' | 'masked' | 'blocked';
export type MaskStyle = 'last4' | 'full';

export const AI_MASK_TOKEN = '[redacted]';

export const DLP_CATEGORIES: readonly DlpCategory[] = ['card', 'ssn', 'id', 'secret'] as const;
export const DLP_SURFACES: readonly DlpSurface[] = ['export', 'report', 'ai'] as const;
export const DLP_ACTIONS: readonly DlpAction[] = ['off', 'audit', 'mask', 'block'] as const;

export const TYPE_CATEGORY: Record<DlpType, DlpCategory> = {
  card: 'card',
  ssn: 'ssn',
  itin: 'ssn',
  iban: 'id',
  ca_sin: 'id',
  uk_nino: 'id',
  aws_access_key: 'secret',
  github_token: 'secret',
  stripe_secret: 'secret',
  slack_token: 'secret',
  google_api_key: 'secret',
  private_key: 'secret',
  jwt: 'secret',
  ai_api_key: 'secret',
  sendgrid_key: 'secret',
  twilio_key: 'secret',
  db_url_password: 'secret',
  generic_secret: 'secret',
};

export interface Finding {
  type: DlpType;
  category: DlpCategory;
  /** Offsets into the scanned string (start inclusive, end exclusive). */
  start: number;
  end: number;
}

export interface DlpPolicy {
  enabled: boolean;
  /** action per surface per category */
  actions: Record<DlpSurface, Record<DlpCategory, DlpAction>>;
  /** Export column names (case-insensitive) that are never scanned, e.g. a column that is meant to hold last-4 only. */
  exemptColumns: string[];
  /** Card and ID masks keep the last 4 characters ('last4') or hide everything ('full'). Secrets are always fully hidden. */
  maskStyle: Record<DlpSurface, MaskStyle>;
}

export interface DlpSummary {
  /** counts by type, e.g. { card: 2, aws_access_key: 1 } */
  byType: Partial<Record<DlpType, number>>;
  total: number;
}

export interface DlpResult<T> {
  value: T;
  outcome: DlpOutcome;
  summary: DlpSummary;
}

export interface RowsResult extends DlpResult<Record<string, unknown>[]> {
  /** Where hits are (column + zero-based row index), capped. Never values. */
  locations: Array<{ row: number; column: string; type: DlpType }>;
}

// ============================================================
// DEFAULT POLICY
// ============================================================
//
// Exports: cards and secrets are blocked (nobody needs a raw PAN or key in a spreadsheet); SSN/ID are only audited
// because payroll and HR exports legitimately contain them: the owner can tighten this per tenant.
// Reports and AI: everything is masked. The AI mask token stays "[redacted]" (existing contract of guardrails.ts).

export const DEFAULT_POLICY: DlpPolicy = {
  enabled: true,
  actions: {
    export: { card: 'block', ssn: 'audit', id: 'audit', secret: 'block' },
    report: { card: 'mask', ssn: 'mask', id: 'mask', secret: 'mask' },
    ai: { card: 'mask', ssn: 'mask', id: 'mask', secret: 'mask' },
  },
  exemptColumns: [],
  maskStyle: { export: 'last4', report: 'last4', ai: 'full' },
};

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isAction = (v: unknown): v is DlpAction => typeof v === 'string' && (DLP_ACTIONS as readonly string[]).includes(v);

/**
 * Turns whatever is stored for a tenant into a complete, valid policy. Unknown or malformed parts fall back to the
 * defaults, so a corrupt row can never switch protection off by accident. Only an explicit `enabled: false` or an
 * explicit action of 'off' disables anything.
 */
export function normalizePolicy(raw: unknown): DlpPolicy {
  const base: DlpPolicy = JSON.parse(JSON.stringify(DEFAULT_POLICY));
  if (!isRecord(raw)) return base;
  if (raw.enabled === false) base.enabled = false;
  if (isRecord(raw.actions)) {
    for (const s of DLP_SURFACES) {
      const surf = raw.actions[s];
      if (!isRecord(surf)) continue;
      for (const c of DLP_CATEGORIES) if (isAction(surf[c])) base.actions[s][c] = surf[c] as DlpAction;
    }
  }
  if (Array.isArray(raw.exemptColumns)) {
    base.exemptColumns = [...new Set(raw.exemptColumns.filter((c): c is string => typeof c === 'string').map((c) => c.trim().toLowerCase()).filter((c) => c.length > 0 && c.length <= 64))].slice(0, 50);
  }
  if (isRecord(raw.maskStyle)) {
    for (const s of DLP_SURFACES) if (raw.maskStyle[s] === 'last4' || raw.maskStyle[s] === 'full') base.maskStyle[s] = raw.maskStyle[s] as MaskStyle;
  }
  return base;
}

/** Strictest outcome wins when a text has several kinds of hits. */
export const RANK: Record<DlpAction, number> = { off: 0, audit: 1, mask: 2, block: 3 };


// ------------------------------------------------------------------ plain-language summary (for error messages and UI)

const TYPE_LABEL: Record<DlpType, [singular: string, plural: string]> = {
  card: ['card number', 'card numbers'],
  ssn: ['Social Security number', 'Social Security numbers'],
  itin: ['taxpayer ID (ITIN)', 'taxpayer IDs (ITIN)'],
  iban: ['IBAN', 'IBANs'],
  ca_sin: ['Canadian SIN', 'Canadian SINs'],
  uk_nino: ['UK National Insurance number', 'UK National Insurance numbers'],
  aws_access_key: ['access key', 'access keys'],
  github_token: ['access key', 'access keys'],
  stripe_secret: ['access key', 'access keys'],
  slack_token: ['access key', 'access keys'],
  google_api_key: ['access key', 'access keys'],
  private_key: ['private key', 'private keys'],
  jwt: ['access token', 'access tokens'],
  ai_api_key: ['access key', 'access keys'],
  sendgrid_key: ['access key', 'access keys'],
  twilio_key: ['access key', 'access keys'],
  db_url_password: ['database password', 'database passwords'],
  generic_secret: ['password or secret', 'passwords or secrets'],
};

/** "2 card numbers, 1 private key". Counts only; never the values. Order is stable (most to least). */
export function describeFindings(summary: DlpSummary): string {
  const grouped = new Map<string, number>();
  for (const [type, n] of Object.entries(summary.byType) as Array<[DlpType, number]>) {
    const [one, many] = TYPE_LABEL[type] ?? [type, type];
    const key = `${one}|${many}`;
    grouped.set(key, (grouped.get(key) ?? 0) + n);
  }
  return [...grouped.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, n]) => {
      const [one, many] = key.split('|');
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(', ');
}
