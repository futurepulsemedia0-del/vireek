// supabase/functions/_shared/sidecar/customerMatch.ts
//
// Suggests which Vireek customer an external customer might be. It only SUGGESTS: every suggestion is stored as
// status 'suggested' and a human must confirm it (external_customer_matches). Nothing is merged silently.
// Pure; indexed so matching N external customers against M Vireek customers is ~O(N + M), not O(N*M).

export interface MatchPerson {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
}
export type MatchReason = 'email' | 'phone' | 'name_exact' | 'name_similar';
export interface MatchSuggestion {
  customerId: string;
  score: number; // 0..1, 3 decimals
  reasons: MatchReason[];
}

const SUFFIX = /\b(llc|l l c|inc|incorporated|co|company|corp|corporation|ltd|limited|pllc|lp|the)\b/g;

export function normalizeName(n: string | null): string {
  if (!n) return '';
  return n
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ')
    .replace(SUFFIX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export const normalizeEmail = (e: string | null): string => (e ?? '').trim().toLowerCase();
/** Last 10 digits; shorter numbers are too weak to match on and return ''. */
export function normalizePhone(p: string | null): string {
  const d = (p ?? '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}
const tokens = (n: string): string[] => n.split(' ').filter((t) => t.length >= 3);

export interface MatchIndex {
  people: Map<string, MatchPerson>;
  byEmail: Map<string, string[]>;
  byPhone: Map<string, string[]>;
  byName: Map<string, string[]>;
  byToken: Map<string, string[]>;
}
const push = (m: Map<string, string[]>, k: string, id: string) => {
  if (!k) return;
  const a = m.get(k);
  if (a) a.push(id);
  else m.set(k, [id]);
};

export function buildMatchIndex(people: readonly MatchPerson[]): MatchIndex {
  const idx: MatchIndex = { people: new Map(), byEmail: new Map(), byPhone: new Map(), byName: new Map(), byToken: new Map() };
  for (const p of people) {
    idx.people.set(p.id, p);
    push(idx.byEmail, normalizeEmail(p.email), p.id);
    push(idx.byPhone, normalizePhone(p.phone), p.id);
    const n = normalizeName(p.name);
    push(idx.byName, n, p.id);
    for (const t of new Set(tokens(n))) push(idx.byToken, t, p.id);
  }
  return idx;
}

const jaccard = (a: string[], b: string[]): number => {
  const A = new Set(a), B = new Set(b);
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  const union = A.size + B.size - inter;
  return union === 0 ? 0 : inter / union;
};

export function suggestMatches(ext: MatchPerson, index: MatchIndex, opts: { min?: number; max?: number } = {}): MatchSuggestion[] {
  const min = opts.min ?? 0.6;
  const max = opts.max ?? 5;
  const hits = new Map<string, Set<MatchReason>>();
  const add = (id: string, r: MatchReason) => {
    const s = hits.get(id);
    if (s) s.add(r);
    else hits.set(id, new Set([r]));
  };
  const email = normalizeEmail(ext.email);
  if (email) for (const id of index.byEmail.get(email) ?? []) add(id, 'email');
  const phone = normalizePhone(ext.phone);
  if (phone) for (const id of index.byPhone.get(phone) ?? []) add(id, 'phone');
  const name = normalizeName(ext.name);
  if (name) {
    for (const id of index.byName.get(name) ?? []) add(id, 'name_exact');
    const et = tokens(name);
    const seen = new Set<string>();
    for (const t of new Set(et)) for (const id of index.byToken.get(t) ?? []) seen.add(id);
    for (const id of seen) {
      if (hits.get(id)?.has('name_exact')) continue;
      const other = index.people.get(id);
      if (other && jaccard(et, tokens(normalizeName(other.name))) >= 0.66) add(id, 'name_similar');
    }
  }
  const BASE: Record<MatchReason, number> = { email: 1, phone: 0.9, name_exact: 0.8, name_similar: 0.62 };
  const out: MatchSuggestion[] = [];
  for (const [customerId, rs] of hits) {
    const reasons = [...rs].sort((a, b) => BASE[b] - BASE[a]);
    const best = BASE[reasons[0] as MatchReason];
    const score = Math.min(1, best + 0.05 * (reasons.length - 1));
    if (score >= min) out.push({ customerId, score: Math.round(score * 1000) / 1000, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.customerId.localeCompare(b.customerId)).slice(0, max);
}
