/* ------------------------------------------------------------------ */
/*  Regional legal pack: region -> notices, template slots and flags.  */
/*                                                                    */
/*  DRAFT ENGINEERING DEFAULTS. NOT LEGAL ADVICE. This file ships no  */
/*  legal text and asserts no law. `level` says how the PRODUCT       */
/*  treats a notice, not what any statute requires.                   */
/*                                                                    */
/*  Pure and import-free on purpose: the browser (cookie banner,      */
/*  legal pages) and the edge functions (consent resolver) import     */
/*  this one file, so there is a single source of truth.              */
/*                                                                    */
/*  Rules:                                                            */
/*   - Unknown region => strictest (UNKNOWN entry), never "no notice". */
/*   - Missing US state / CA province => the stricter variant.        */
/*   - Nothing here may weaken what the cookie engine, the voice      */
/*     start plan or the consent resolver already do; tests pin it.   */
/*   - Every template is an empty slot. Approved text lives in the    */
/*     owner's own legal-document slots (regionConfig/legalSlots).    */
/*                                                                    */
/*  TODO(counsel): review every entry, level and flag below per       */
/*  jurisdiction, then record sign-off in LEGAL_PACK_SIGNOFF.         */
/* ------------------------------------------------------------------ */

export const LEGAL_PACK_VERSION = 1;
export const COUNSEL_TODO = 'TODO(counsel)';
export const OWNER_TODO = 'TODO(owner)';

export type NoticeKind = 'call_recording_consent' | 'marketing_consent' | 'ai_disclosure' | 'cookie_consent' | 'impressum';
export const NOTICE_KINDS: readonly NoticeKind[] = ['call_recording_consent', 'marketing_consent', 'ai_disclosure', 'cookie_consent', 'impressum'] as const;

/** required = the product must present it (fail closed). proposed = present where cheap, counsel decides. not_proposed = not added by default. */
export type NoticeLevel = 'required' | 'proposed' | 'not_proposed';

export type LegalRegionId = 'US' | 'US-CA' | 'CA' | 'CA-QC' | 'GB' | 'EU' | 'DE' | 'AT' | 'CH' | 'AU' | 'UNKNOWN';
export const LEGAL_REGION_IDS: readonly LegalRegionId[] = ['US', 'US-CA', 'CA', 'CA-QC', 'GB', 'EU', 'DE', 'AT', 'CH', 'AU', 'UNKNOWN'] as const;

/** Keys of src/lib/regionConfig/legalSlots.ts LegalSlotKey (duplicated as a string union to stay import-free; a test pins it). */
export type SlotKey = 'cookie_notice' | 'marketing_consent_text' | 'privacy_notice';

export interface NoticeRule {
  kind: NoticeKind;
  level: NoticeLevel;
  /** App route that presents the notice, or null when it is shown inline (banner, call script). */
  path: string | null;
  /** Owner-attached, counsel-approved text lives in this legal-document slot. null = no slot. */
  slotKey: SlotKey | null;
  /** Stable id of the empty template for this region and notice. */
  templateId: string;
  /** Always null: the pack ships no legal text. */
  body: null;
  /** Open item until counsel approves the notice and its wording. */
  todo: typeof COUNSEL_TODO;
}

export interface RegionFlags {
  /** Cookie engine model. Only 'opt_in' exists today (src/lib/consent/engine.ts). */
  cookieModel: 'opt_in';
  /** Global Privacy Control / Do Not Track switch marketing off (engine.ts applySignals). */
  honorGpc: boolean;
  /** Reject is rendered as prominently as Accept (ConsentBanner.tsx, asserted in ConsentManager.test.tsx). */
  rejectEqualToAccept: boolean;
  /** AI disclosure comes before the recording notice on every AI-spoken call (callStartPlan.ts). */
  aiDisclosureBeforeRecordingNotice: boolean;
  /** Marketing needs an explicit, unticked choice (mirrors regionConfig/consentHooks.ts). */
  marketingExplicitOptIn: boolean;
  /** Route of the privacy-rights page that is specific to this region, if any. */
  privacyRightsPath: string | null;
  /** EU AI Act Article 50 review is open for this region (docs/compliance/voice-consent-and-ai-disclosure.md section 4). */
  euAiActReview: boolean;
}

export interface RegionalLegalEntry {
  id: LegalRegionId;
  name: string;
  /** Regimes this region maps to. Mirrors packPrivacy.regimesFor(); a test pins equality. */
  regimes: readonly string[];
  notices: Readonly<Record<NoticeKind, NoticeRule>>;
  flags: Readonly<RegionFlags>;
  /** Open items for this region. */
  todos: readonly string[];
}

export interface LegalPackSignoff { counsel: string; date: string }
/** Counsel sign-off. null = draft. Fill only after written approval; consumers must not relax anything on their own. */
export const LEGAL_PACK_SIGNOFF: LegalPackSignoff | null = null;

export function legalPackStatus(signoff: LegalPackSignoff | null = LEGAL_PACK_SIGNOFF): 'draft' | 'approved' {
  return signoff && signoff.counsel.trim() && /^\d{4}-\d{2}-\d{2}$/.test(signoff.date) ? 'approved' : 'draft';
}

/* ------------------------------ builders ----------------------------- */

const PATH: Record<NoticeKind, string | null> = {
  call_recording_consent: '/call-recording-consent',
  marketing_consent: null,
  ai_disclosure: '/ai-disclosure',
  cookie_consent: '/cookies',
  impressum: '/impressum',
};
const SLOT: Record<NoticeKind, SlotKey | null> = {
  call_recording_consent: null,
  marketing_consent: 'marketing_consent_text',
  ai_disclosure: null,
  cookie_consent: 'cookie_notice',
  impressum: null,
};

function rule(region: LegalRegionId, kind: NoticeKind, level: NoticeLevel): NoticeRule {
  return { kind, level, path: PATH[kind], slotKey: SLOT[kind], templateId: `${region}.${kind}`, body: null, todo: COUNSEL_TODO };
}

function notices(region: LegalRegionId, impressum: NoticeLevel): Readonly<Record<NoticeKind, NoticeRule>> {
  // Strictest baseline everywhere: only the Impressum level differs between regions.
  return Object.freeze({
    call_recording_consent: Object.freeze(rule(region, 'call_recording_consent', 'required')),
    marketing_consent: Object.freeze(rule(region, 'marketing_consent', 'required')),
    ai_disclosure: Object.freeze(rule(region, 'ai_disclosure', 'required')),
    cookie_consent: Object.freeze(rule(region, 'cookie_consent', 'required')),
    impressum: Object.freeze(rule(region, 'impressum', impressum)),
  });
}

function flags(o: Partial<RegionFlags> = {}): Readonly<RegionFlags> {
  return Object.freeze({
    cookieModel: 'opt_in', honorGpc: true, rejectEqualToAccept: true, aiDisclosureBeforeRecordingNotice: true,
    marketingExplicitOptIn: true, privacyRightsPath: null, euAiActReview: false, ...o,
  });
}

function entry(id: LegalRegionId, name: string, regimes: readonly string[], impressum: NoticeLevel, f: Partial<RegionFlags>, todos: readonly string[]): RegionalLegalEntry {
  return Object.freeze({
    id, name, regimes: Object.freeze([...regimes]), notices: notices(id, impressum), flags: flags(f),
    todos: Object.freeze([`${COUNSEL_TODO}: confirm the notice set, levels and flags for ${name}.`, ...todos]),
  });
}

const ENTITY_TODO = `${OWNER_TODO}: LEGAL_ENTITY in src/lib/legalEntity.ts must be filled from the company registration before any Impressum is published.`;
const EU_TODO = `${COUNSEL_TODO}: EU AI Act Article 50 role (provider or deployer) and timing; see docs/compliance/voice-consent-and-ai-disclosure.md section 4.`;

export const REGIONAL_LEGAL: Readonly<Record<LegalRegionId, RegionalLegalEntry>> = Object.freeze({
  'US': entry('US', 'United States (outside California)', ['CAN_SPAM'], 'not_proposed', { marketingExplicitOptIn: false },
    [`${COUNSEL_TODO}: other US state privacy and recording laws; see docs/compliance/state-ai-laws.md and state-contact-rules.md.`]),
  'US-CA': entry('US-CA', 'California, United States', ['CCPA', 'CAN_SPAM'], 'not_proposed', { marketingExplicitOptIn: false, privacyRightsPath: '/ccpa' },
    [`${COUNSEL_TODO}: CCPA/CPRA notices and opt-out links.`]),
  'CA': entry('CA', 'Canada (outside Quebec)', ['PIPEDA', 'CASL'], 'not_proposed', {},
    [`${COUNSEL_TODO}: CASL consent wording and evidence.`]),
  'CA-QC': entry('CA-QC', 'Quebec, Canada', ['PIPEDA', 'QC_LAW25', 'CASL'], 'not_proposed', {},
    [`${COUNSEL_TODO}: Quebec language and Law 25 notice requirements.`]),
  'GB': entry('GB', 'United Kingdom', ['UK_GDPR'], 'not_proposed', {},
    [`${COUNSEL_TODO}: PECR cookie and marketing rules; business-call recording notice.`]),
  'EU': entry('EU', 'European Union (other member states)', ['GDPR'], 'proposed', { euAiActReview: true },
    [EU_TODO, `${COUNSEL_TODO}: per-member-state provider-identification pages (Impressum equivalents).`, ENTITY_TODO]),
  'DE': entry('DE', 'Germany', ['GDPR'], 'required', { euAiActReview: true },
    [EU_TODO, `${COUNSEL_TODO}: Impressum required fields and the cookie/telemedia rules (src/pages/ImpressumPage.tsx cites DDG section 5).`, ENTITY_TODO]),
  'AT': entry('AT', 'Austria', ['GDPR'], 'proposed', { euAiActReview: true },
    [EU_TODO, `${COUNSEL_TODO}: Austrian provider-identification requirements (src/lib/legalEntity.ts names AT).`, ENTITY_TODO]),
  'CH': entry('CH', 'Switzerland', [], 'proposed', {},
    [`${COUNSEL_TODO}: Swiss data-protection and provider-identification requirements (src/lib/legalEntity.ts names CH).`, ENTITY_TODO]),
  'AU': entry('AU', 'Australia', ['AU_PRIVACY', 'AU_SPAM'], 'not_proposed', {},
    [`${COUNSEL_TODO}: Spam Act consent and state surveillance-device laws.`]),
  'UNKNOWN': entry('UNKNOWN', 'Unknown or unmodelled region', [], 'proposed', {},
    [`${COUNSEL_TODO}: decide which further countries to model.`]),
});

/* ------------------------------ resolution --------------------------- */

const EU_MEMBERS: ReadonlySet<string> = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
]);
export const EU_MEMBER_CODES: readonly string[] = Object.freeze([...EU_MEMBERS].sort());

const clean = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();

export interface LegalRegionInput { country?: string | null; subdivision?: string | null }
export interface ResolvedLegalRegion { id: LegalRegionId; /** true when the stricter variant was chosen because the state/province was missing, or the region is unknown. */ defaulted: boolean }

export function resolveLegalRegion(input: LegalRegionInput | null | undefined): ResolvedLegalRegion {
  const c = clean(input?.country);
  const sub = clean(input?.subdivision);
  if (!/^[A-Z]{2}$/.test(c)) return { id: 'UNKNOWN', defaulted: true };
  if (c === 'US') return sub === 'CA' ? { id: 'US-CA', defaulted: false } : sub ? { id: 'US', defaulted: false } : { id: 'US-CA', defaulted: true };
  if (c === 'CA') return sub === 'QC' ? { id: 'CA-QC', defaulted: false } : sub ? { id: 'CA', defaulted: false } : { id: 'CA-QC', defaulted: true };
  if (c === 'GB') return { id: 'GB', defaulted: false };
  if (c === 'AU') return { id: 'AU', defaulted: false };
  if (c === 'DE') return { id: 'DE', defaulted: false };
  if (c === 'AT') return { id: 'AT', defaulted: false };
  if (c === 'CH') return { id: 'CH', defaulted: false };
  if (EU_MEMBERS.has(c)) return { id: 'EU', defaulted: false };
  return { id: 'UNKNOWN', defaulted: true };
}

/**
 * Country hint from a BCP-47 tag. Only an explicit region subtag counts ("de-DE" -> DE). A bare language ("de") says nothing about
 * where the person is, so it returns {} and resolves to the strictest entry. A hint only ever ADDS notices; it never removes one.
 */
export function legalRegionFromLocale(tag: string | null | undefined): LegalRegionInput {
  const m = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?-([A-Za-z]{2})(?:-|$)/.exec((tag ?? '').trim());
  return m ? { country: m[1].toUpperCase() } : {};
}

export interface LegalPackView {
  region: LegalRegionId;
  defaulted: boolean;
  reviewStatus: 'draft' | 'approved';
  entry: RegionalLegalEntry;
  /** Notices with level 'required', in NOTICE_KINDS order. */
  required: readonly NoticeRule[];
  /** Notices with level 'proposed'. */
  proposed: readonly NoticeRule[];
}

export function legalPackFor(input: LegalRegionInput | null | undefined): LegalPackView {
  const { id, defaulted } = resolveLegalRegion(input);
  const e = REGIONAL_LEGAL[id];
  const all = NOTICE_KINDS.map((k) => e.notices[k]);
  return {
    region: id, defaulted, reviewStatus: legalPackStatus(), entry: e,
    required: all.filter((n) => n.level === 'required'),
    proposed: all.filter((n) => n.level === 'proposed'),
  };
}

/** Notices that apply to either party: the stricter level per kind wins. */
export function strictestNotices(...views: ReadonlyArray<LegalPackView | null | undefined>): NoticeKind[] {
  const present = views.filter((v): v is LegalPackView => !!v);
  return NOTICE_KINDS.filter((k) => present.some((v) => v.entry.notices[k].level === 'required'));
}

/** True when the cookie banner should carry a direct Impressum link (level 'required'; other regions reach it through the footer). */
export function showImpressumInBanner(view: LegalPackView): boolean {
  return view.entry.notices.impressum.level === 'required' && view.entry.notices.impressum.path !== null;
}

/** Every open TODO across the pack, for the owner/counsel hand-off list. De-duplicated, stable order. */
export function listOpenTodos(): string[] {
  const out: string[] = [];
  for (const id of LEGAL_REGION_IDS) for (const t of REGIONAL_LEGAL[id].todos) if (!out.includes(t)) out.push(t);
  return out;
}
