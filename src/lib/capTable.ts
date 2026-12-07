/**
 * Cap table and equity register for Vireek's OWN company (allowlisted staff only). Pure logic: no I/O, no clock reads,
 * no imports. Dates are 'YYYY-MM-DD' strings supplied by the caller (UTC calendar dates).
 *
 * This is arithmetic on the figures a person typed in. It is not valuation advice and not a legal record of title.
 * Not modelled (legal terms): SAFEs, convertible notes, liquidation preferences, anti-dilution, acceleration,
 * secondary sales, tax treatment. TODO(counsel): review before anything here is relied on outside Vireek.
 * Schema and access rules: supabase/migrations/20290314000002_cap_table.sql.
 */

export type InstrumentKind = 'common_shares' | 'preferred_shares' | 'option' | 'rsu' | 'warrant';
export type InstrumentStatus = 'active' | 'exercised' | 'cancelled' | 'expired';
export type HolderKind = 'founder' | 'employee' | 'advisor' | 'investor' | 'entity' | 'other';
export type HolderStatus = 'active' | 'inactive';

export const INSTRUMENT_KINDS: readonly InstrumentKind[] = ['common_shares', 'preferred_shares', 'option', 'rsu', 'warrant'];
export const HOLDER_KINDS: readonly HolderKind[] = ['founder', 'employee', 'advisor', 'investor', 'entity', 'other'];
export const VEST_EVERY_OPTIONS: readonly number[] = [1, 3, 6, 12];

export const LIMITS = {
  maxQuantity: 1_000_000_000_000,
  maxMonthsVest: 240,
  maxMonthsCliff: 120,
  displayName: 120,
  note: 500,
  approvalRef: 120,
  minDate: '2000-01-01',
  maxMoney: 1e15,
} as const;

/** Kinds that carry an exercise price and can be partly exercised. */
export const isExercisable = (k: InstrumentKind): boolean => k === 'option' || k === 'warrant';
/** Kinds that draw from the option pool. Warrants do not. */
export const drawsFromPool = (k: InstrumentKind): boolean => k === 'option' || k === 'rsu';

export interface CapHolder {
  id: string;
  holder_key: string;
  display_name: string;
  holder_kind: HolderKind;
  status: HolderStatus;
  note: string | null;
}

export interface CapInstrument {
  id: string;
  holder_id: string;
  kind: InstrumentKind;
  quantity: number;
  exercised_quantity: number;
  strike_price: number | null;
  currency: string;
  issued_on: string;
  vest_start_on: string | null;
  cliff_months: number;
  vest_months: number;
  vest_every_months: number;
  status: InstrumentStatus;
  approved_on: string | null;
  approval_ref: string | null;
  note: string | null;
}

// ---------------------------------------------------------------------------------------------
// Dates and vesting
// ---------------------------------------------------------------------------------------------

const isIsoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Adds calendar months in UTC; a day that does not exist in the target month clamps to its last day (31 Jan + 1 = 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12 + 1;
  const daysInMonth = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(Math.min(d, daysInMonth)).padStart(2, '0')}`;
}

/** Whole months from `start` that have fully elapsed by `asOf` (0 when asOf is before start). */
export function completedMonths(start: string, asOf: string): number {
  if (asOf < start) return 0;
  const [sy, sm] = start.split('-').map(Number);
  const [ay, am] = asOf.split('-').map(Number);
  let m = (ay - sy) * 12 + (am - sm);
  if (addMonths(start, m) > asOf) m -= 1;
  return Math.max(0, m);
}

export type VestingTerms = Pick<CapInstrument, 'quantity' | 'issued_on' | 'vest_start_on' | 'cliff_months' | 'vest_months' | 'vest_every_months'>;

/**
 * Units vested at `asOf`, ignoring status. Nothing before the cliff; everything at or after the end; in between,
 * whole vesting periods (every N months) rounded DOWN to whole units, and never less than the cliff amount once the
 * cliff has passed. `vest_months = 0` means fully vested from the start date.
 */
export function vestedQuantity(t: VestingTerms, asOf: string): number {
  const start = t.vest_start_on ?? t.issued_on;
  if (asOf < start) return 0;
  if (t.vest_months <= 0) return t.quantity;
  const m = completedMonths(start, asOf);
  if (m < t.cliff_months) return 0;
  if (m >= t.vest_months) return t.quantity;
  const every = Math.max(1, t.vest_every_months);
  const vestedMonths = Math.max(Math.floor(m / every) * every, t.cliff_months);
  return Math.min(t.quantity, Math.floor((t.quantity * vestedMonths) / t.vest_months));
}

// ---------------------------------------------------------------------------------------------
// Fully diluted summary
// ---------------------------------------------------------------------------------------------

export interface HolderRow {
  holder: CapHolder;
  /** Issued shares held outright (active common and preferred). */
  shares: number;
  /** Shares that came from exercising options or warrants. */
  exercised: number;
  /** Options, RSUs and warrants still outstanding. */
  unexercised: number;
  vested: number;
  unvested: number;
  fullyDiluted: number;
  /** Fraction of the fully diluted total (0–1). */
  pct: number;
}

export type CapWarning = 'pool_not_set' | 'pool_over_allocated' | 'orphan_instruments' | 'no_holders';

export interface CapTableSummary {
  asOf: string;
  rows: HolderRow[];
  outstanding: number;
  unexercised: number;
  poolReserved: number;
  poolUsed: number;
  poolUnallocated: number;
  fullyDiluted: number;
  warnings: CapWarning[];
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

export function buildCapTable(
  holders: readonly CapHolder[],
  instruments: readonly CapInstrument[],
  settings: { option_pool_reserved: number },
  asOf: string,
): CapTableSummary {
  const byHolder = new Map<string, CapInstrument[]>();
  for (const i of instruments) byHolder.set(i.holder_id, [...(byHolder.get(i.holder_id) ?? []), i]);
  const known = new Set(holders.map((h) => h.id));
  const orphans = instruments.filter((i) => !known.has(i.holder_id));

  const rows: HolderRow[] = holders.map((holder) => {
    const mine = byHolder.get(holder.id) ?? [];
    let shares = 0;
    let exercised = 0;
    let unexercised = 0;
    let vested = 0;
    let unvested = 0;
    for (const i of mine) {
      // Shares that came from an exercise stay outstanding whatever happens to the rest of the instrument.
      if (isExercisable(i.kind)) {
        exercised += i.exercised_quantity;
        vested += i.exercised_quantity;
      }
      if (i.status !== 'active') continue;
      const vestedUnits = vestedQuantity(i, asOf);
      if (i.kind === 'common_shares' || i.kind === 'preferred_shares') {
        shares += i.quantity;
        vested += vestedUnits;
        unvested += i.quantity - vestedUnits;
      } else {
        const open = i.quantity - i.exercised_quantity;
        const vestedOpen = Math.max(0, Math.min(open, vestedUnits - i.exercised_quantity));
        unexercised += open;
        vested += vestedOpen;
        unvested += open - vestedOpen;
      }
    }
    return { holder, shares, exercised, unexercised, vested, unvested, fullyDiluted: shares + exercised + unexercised, pct: 0 };
  });

  const outstanding = sum(rows.map((r) => r.shares + r.exercised));
  const unexercisedTotal = sum(rows.map((r) => r.unexercised));
  const poolUsed = sum(
    instruments.filter((i) => drawsFromPool(i.kind) && (i.status === 'active' || i.status === 'exercised')).map((i) => i.quantity),
  );
  const poolReserved = settings.option_pool_reserved;
  const poolUnallocated = Math.max(0, poolReserved - poolUsed);
  const fullyDiluted = outstanding + unexercisedTotal + poolUnallocated;

  for (const r of rows) r.pct = fullyDiluted > 0 ? r.fullyDiluted / fullyDiluted : 0;
  rows.sort((a, b) => b.fullyDiluted - a.fullyDiluted || a.holder.display_name.localeCompare(b.holder.display_name));

  const warnings: CapWarning[] = [];
  if (holders.length === 0) warnings.push('no_holders');
  if (poolUsed > 0 && poolReserved === 0) warnings.push('pool_not_set');
  else if (poolUsed > poolReserved) warnings.push('pool_over_allocated');
  if (orphans.length > 0) warnings.push('orphan_instruments');

  return { asOf, rows, outstanding, unexercised: unexercisedTotal, poolReserved, poolUsed, poolUnallocated, fullyDiluted, warnings };
}

// ---------------------------------------------------------------------------------------------
// Hypothetical priced round (illustrative arithmetic; no valuation advice)
// ---------------------------------------------------------------------------------------------

export interface RoundInput {
  /** Pre-money figure typed in by the user, in any one currency. */
  preMoney: number;
  /** New money in the same currency. */
  investment: number;
  /** Optional: unallocated pool as a percent (0–100) of the post-round fully diluted total. null = no top-up. */
  poolTargetPct: number | null;
}

export type RoundError = 'invalid_amount' | 'no_existing_shares' | 'invalid_pool_target' | 'pool_target_unreachable' | 'investment_too_small' | 'too_large';

export interface RoundRow {
  holderId: string;
  label: string;
  shares: number;
  pctBefore: number;
  pctAfter: number;
  /** Change in ownership, in percentage points (negative = diluted). */
  deltaPoints: number;
}

export interface RoundResult {
  ok: true;
  pricePerShare: number;
  newPoolShares: number;
  investorShares: number;
  existingFullyDiluted: number;
  postRoundShares: number;
  /** price per share × post-round fully diluted shares. Differs slightly from pre + investment because shares are whole. */
  effectivePostMoney: number;
  investorPct: number;
  poolPctBefore: number;
  poolPctAfter: number;
  rows: RoundRow[];
}

/**
 * Standard "pool in the pre-money" mechanics:
 *   price = preMoney / (existing fully diluted + new pool shares)
 *   investor shares = floor(investment / price)
 * New pool shares N are the smallest whole number that makes (unallocated + N) / post-round total >= target.
 * Closed form: with k = (pre + inv) / pre and p = target, N = (p·k·E − U) / (1 − p·k), rounded up, never negative.
 * Every figure is an integer number of shares; ownership always adds up to 100%.
 */
export function simulateRound(table: CapTableSummary, input: RoundInput): RoundResult | { ok: false; error: RoundError } {
  const { preMoney, investment, poolTargetPct } = input;
  const money = (x: number) => Number.isFinite(x) && x > 0 && x <= LIMITS.maxMoney;
  if (!money(preMoney) || !money(investment)) return { ok: false, error: 'invalid_amount' };
  const E = table.fullyDiluted;
  const U = table.poolUnallocated;
  if (!Number.isSafeInteger(E) || E <= 0) return { ok: false, error: 'no_existing_shares' };

  let newPool = 0;
  let target: number | null = null;
  if (poolTargetPct !== null) {
    if (!Number.isFinite(poolTargetPct) || poolTargetPct < 0 || poolTargetPct >= 100) return { ok: false, error: 'invalid_pool_target' };
    target = poolTargetPct / 100;
    const k = (preMoney + investment) / preMoney;
    if (target * k >= 1) return { ok: false, error: 'pool_target_unreachable' };
    newPool = Math.max(0, Math.ceil((target * k * E - U) / (1 - target * k) - 1e-9));
  }

  const build = (n: number) => {
    const price = preMoney / (E + n);
    const investor = Math.floor(investment / price);
    return { price, investor, total: E + n + investor };
  };
  let b = build(newPool);
  // Floating-point guard: nudge the pool up (at most a few shares) if rounding left the target unmet.
  for (let guard = 0; target !== null && guard < 5 && b.investor >= 1 && (U + newPool) / b.total < target - 1e-12; guard += 1) {
    newPool += 1;
    b = build(newPool);
  }
  if (b.investor < 1) return { ok: false, error: 'investment_too_small' };
  if (!Number.isSafeInteger(b.total)) return { ok: false, error: 'too_large' };

  const T = b.total;
  const rows: RoundRow[] = table.rows
    .filter((r) => r.fullyDiluted > 0)
    .map((r) => {
      const before = r.fullyDiluted / E;
      const after = r.fullyDiluted / T;
      return { holderId: r.holder.id, label: r.holder.display_name, shares: r.fullyDiluted, pctBefore: before, pctAfter: after, deltaPoints: (after - before) * 100 };
    });

  return {
    ok: true,
    pricePerShare: b.price,
    newPoolShares: newPool,
    investorShares: b.investor,
    existingFullyDiluted: E,
    postRoundShares: T,
    effectivePostMoney: b.price * T,
    investorPct: b.investor / T,
    poolPctBefore: U / E,
    poolPctAfter: (U + newPool) / T,
    rows,
  };
}

// ---------------------------------------------------------------------------------------------
// Draft validation (mirrors the SQL constraints so the UI can explain before the database refuses)
// ---------------------------------------------------------------------------------------------

/** E-mail addresses, SSN-like patterns and runs of 9+ digits are rejected from free text (same rule as the database). */
export function containsPersonalId(text: string): boolean {
  if (text.includes('@')) return true;
  if (/[0-9]{3}-[0-9]{2}-[0-9]{4}/.test(text)) return true;
  return /[0-9]{9,}/.test(text.replace(/[ .-]/g, ''));
}

export function holderKeyFrom(displayName: string, suffix: string): string {
  const slug = displayName.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const tail = suffix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'x';
  return `${slug || 'holder'}-${tail}`;
}

export interface HolderDraft { displayName: string; holderKind: HolderKind | ''; note: string }
export type HolderDraftError = 'displayName' | 'holderKind' | 'note' | 'personalId';
export type HolderDraftErrors = Partial<Record<keyof HolderDraft, HolderDraftError>>;

export function validateHolderDraft(d: HolderDraft): { ok: true; payload: { display_name: string; holder_kind: HolderKind; note: string | null } } | { ok: false; errors: HolderDraftErrors } {
  const errors: HolderDraftErrors = {};
  const name = d.displayName.trim();
  const note = d.note.trim();
  if (name.length < 1 || name.length > LIMITS.displayName) errors.displayName = 'displayName';
  else if (containsPersonalId(name)) errors.displayName = 'personalId';
  if (!HOLDER_KINDS.includes(d.holderKind as HolderKind)) errors.holderKind = 'holderKind';
  if (note.length > LIMITS.note) errors.note = 'note';
  else if (containsPersonalId(note)) errors.note = 'personalId';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, payload: { display_name: name, holder_kind: d.holderKind as HolderKind, note: note || null } };
}

export interface InstrumentDraft {
  holderId: string;
  kind: InstrumentKind | '';
  quantity: string;
  strikePrice: string;
  currency: string;
  issuedOn: string;
  vestStartOn: string;
  cliffMonths: string;
  vestMonths: string;
  vestEvery: string;
  approvedOn: string;
  approvalRef: string;
  note: string;
}

export type InstrumentDraftError =
  | 'holderId' | 'kind' | 'quantity' | 'strikePrice' | 'strikeNotAllowed' | 'currency' | 'issuedOn' | 'issuedFuture' | 'vestStartOn'
  | 'cliffMonths' | 'vestMonths' | 'vestEvery' | 'cliffTooLong' | 'approvedOn' | 'approvalRef' | 'note' | 'personalId';
export type InstrumentDraftErrors = Partial<Record<keyof InstrumentDraft, InstrumentDraftError>>;

export interface InstrumentPayload {
  holder_id: string;
  kind: InstrumentKind;
  quantity: number;
  strike_price: number | null;
  currency: string;
  issued_on: string;
  vest_start_on: string | null;
  cliff_months: number;
  vest_months: number;
  vest_every_months: number;
  approved_on: string | null;
  approval_ref: string | null;
  note: string | null;
}

export const emptyInstrumentDraft = (): InstrumentDraft => ({
  holderId: '', kind: '', quantity: '', strikePrice: '', currency: 'USD', issuedOn: '', vestStartOn: '',
  cliffMonths: '0', vestMonths: '0', vestEvery: '1', approvedOn: '', approvalRef: '', note: '',
});

const digits = (s: string): string => s.replace(/[,\s]/g, '');

export function validateInstrumentDraft(
  d: InstrumentDraft,
  today: string,
): { ok: true; payload: InstrumentPayload } | { ok: false; errors: InstrumentDraftErrors } {
  const errors: InstrumentDraftErrors = {};
  if (!d.holderId) errors.holderId = 'holderId';
  const kind = INSTRUMENT_KINDS.find((k) => k === d.kind);
  if (!kind) errors.kind = 'kind';

  const qRaw = digits(d.quantity);
  const quantity = /^\d{1,13}$/.test(qRaw) ? Number(qRaw) : NaN;
  if (!(quantity >= 1 && quantity <= LIMITS.maxQuantity)) errors.quantity = 'quantity';

  let strike: number | null = null;
  if (kind && isExercisable(kind)) {
    const sRaw = digits(d.strikePrice);
    if (/^\d{1,12}(\.\d{1,6})?$/.test(sRaw)) strike = Number(sRaw);
    else errors.strikePrice = 'strikePrice';
  } else if (d.strikePrice.trim() !== '') {
    errors.strikePrice = 'strikeNotAllowed';
  }

  const currency = d.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = 'currency';

  if (!isIsoDate(d.issuedOn) || d.issuedOn < LIMITS.minDate) errors.issuedOn = 'issuedOn';
  else if (d.issuedOn > nextDay(today)) errors.issuedOn = 'issuedFuture';
  if (d.vestStartOn !== '' && (!isIsoDate(d.vestStartOn) || d.vestStartOn < LIMITS.minDate)) errors.vestStartOn = 'vestStartOn';
  if (d.approvedOn !== '' && (!isIsoDate(d.approvedOn) || d.approvedOn < LIMITS.minDate)) errors.approvedOn = 'approvedOn';

  const cliff = /^\d{1,3}$/.test(d.cliffMonths.trim()) ? Number(d.cliffMonths) : NaN;
  const vest = /^\d{1,3}$/.test(d.vestMonths.trim()) ? Number(d.vestMonths) : NaN;
  const every = Number(d.vestEvery);
  if (!(cliff >= 0 && cliff <= LIMITS.maxMonthsCliff)) errors.cliffMonths = 'cliffMonths';
  if (!(vest >= 0 && vest <= LIMITS.maxMonthsVest)) errors.vestMonths = 'vestMonths';
  if (!VEST_EVERY_OPTIONS.includes(every)) errors.vestEvery = 'vestEvery';
  if (!errors.cliffMonths && !errors.vestMonths && cliff > vest) errors.cliffMonths = 'cliffTooLong';

  const ref = d.approvalRef.trim();
  const note = d.note.trim();
  if (ref.length > LIMITS.approvalRef) errors.approvalRef = 'approvalRef';
  else if (containsPersonalId(ref)) errors.approvalRef = 'personalId';
  if (note.length > LIMITS.note) errors.note = 'note';
  else if (containsPersonalId(note)) errors.note = 'personalId';

  if (Object.keys(errors).length > 0 || !kind) return { ok: false, errors };
  return {
    ok: true,
    payload: {
      holder_id: d.holderId,
      kind,
      quantity,
      strike_price: strike,
      currency,
      issued_on: d.issuedOn,
      vest_start_on: d.vestStartOn || null,
      cliff_months: cliff,
      vest_months: vest,
      vest_every_months: every,
      approved_on: d.approvedOn || null,
      approval_ref: ref || null,
      note: note || null,
    },
  };
}

function nextDay(date: string): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export function validatePoolReserved(raw: string): { ok: true; value: number } | { ok: false } {
  const v = digits(raw);
  if (!/^\d{1,13}$/.test(v)) return { ok: false };
  const n = Number(v);
  return n <= LIMITS.maxQuantity ? { ok: true, value: n } : { ok: false };
}

/** Parses a money/percent field typed by a person ("8,000,000", "12.5"). NaN when it is not a plain positive number. */
export function parseAmount(raw: string): number {
  const v = raw.replace(/[,\s]/g, '');
  return /^\d{1,15}(\.\d{1,6})?$/.test(v) ? Number(v) : Number.NaN;
}
