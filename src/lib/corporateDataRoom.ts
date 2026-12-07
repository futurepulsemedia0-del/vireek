/**
 * Corporate data room for Vireek's OWN company (staff only). Pure logic: no I/O, no clock reads.
 * Vocabulary and status credit come from src/lib/valuation.ts so both data rooms score the same way.
 * Server rules live in supabase/migrations/20290314000001_corporate_data_room.sql; the checks here mirror them
 * so the UI can explain a problem before the database rejects it.
 */
import {
  DATA_ROOM_CATEGORIES,
  DATA_ROOM_STATUSES,
  STATUS_CREDIT,
  readinessBand,
  type DataRoomCategory,
  type DataRoomStatus,
  type ReadinessBand,
} from '@/lib/valuation';

export { DATA_ROOM_CATEGORIES, DATA_ROOM_STATUSES };
export type { DataRoomCategory, DataRoomStatus };

export const BUCKET = 'corporate-data-room';
export const LIMITS = {
  title: 200,
  hint: 300,
  note: 1000,
  ownerRole: 120,
  linkLabel: 120,
  linkUrl: 500,
  maxEvidence: 20,
  fileBytes: 26_214_400,
  fileName: 120,
  minDate: '2020-01-01',
} as const;

export const ALLOWED_MIME: readonly string[] = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

export interface EvidenceLink { label: string; url: string }
export interface PrivateFile { path: string; name: string; size_bytes: number; mime: string }

export interface CorporateItem {
  id: string;
  item_key: string;
  category: DataRoomCategory;
  title: string;
  hint: string | null;
  weight: 1 | 2 | 3;
  status: DataRoomStatus;
  owner_role: string | null;
  due_on: string | null;
  reviewed_on: string | null;
  file_links: EvidenceLink[];
  private_files: PrivateFile[];
  note: string | null;
  is_custom: boolean;
  updated_at: string;
}

// ---------------------------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------------------------

export const evidenceCount = (i: Pick<CorporateItem, 'file_links' | 'private_files'>): number =>
  i.file_links.length + i.private_files.length;

const SECRET_QUERY = /[?&;](token|key|secret|password|pwd|sig|signature|access_token|api_key|apikey)=/i;
const SECRET_TEXT = /(BEGIN [A-Z ]*PRIVATE KEY|sk_live_[A-Za-z0-9]|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.eyJ)/i;

/** True when free text looks like key material. The database refuses it too; this is only for a clear message. */
export const looksLikeSecret = (text: string): boolean => SECRET_TEXT.test(text);

export type LinkError = 'label' | 'url' | 'secret' | 'duplicate';

/** https URL (no credentials, no secret-looking query) or a repository path under docs/. */
export function validateLink(raw: EvidenceLink): { ok: true; link: EvidenceLink } | { ok: false; error: LinkError } {
  const label = raw.label.trim();
  const url = raw.url.trim();
  if (label.length < 1 || label.length > LIMITS.linkLabel) return { ok: false, error: 'label' };
  if (SECRET_QUERY.test(url)) return { ok: false, error: 'secret' };
  const https = /^https:\/\/[^\s]{1,500}$/.test(url) && !/^https:\/\/[^/]*@/.test(url);
  const docs = /^docs\/[A-Za-z0-9_./-]{1,300}$/.test(url);
  if (!(https || docs) || url.includes('..') || url.length > LIMITS.linkUrl) return { ok: false, error: 'url' };
  return { ok: true, link: { label, url } };
}

export function addLink(
  existing: readonly EvidenceLink[],
  raw: EvidenceLink,
): { ok: true; links: EvidenceLink[] } | { ok: false; error: LinkError | 'limit' } {
  const v = validateLink(raw);
  if (!v.ok) return v;
  if (existing.some((l) => l.url === v.link.url)) return { ok: false, error: 'duplicate' };
  if (existing.length >= LIMITS.maxEvidence) return { ok: false, error: 'limit' };
  return { ok: true, links: [...existing, v.link] };
}

/** Storage object name: items/<item id>/<timestamp>-<safe file name>. The server pattern is [A-Za-z0-9._-]{1,120}. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[.-]+|[-.]+$/g, '');
  return cleaned.slice(0, 80) || 'file';
}

export function storagePath(itemId: string, stamp: number, fileName: string): string {
  return `items/${itemId}/${Math.trunc(stamp)}-${safeFileName(fileName)}`.slice(0, 6 + 36 + 1 + LIMITS.fileName);
}

export type FileError = 'size' | 'type' | 'empty' | 'limit';

export function validateFile(file: { size: number; type: string }, currentCount: number): FileError | null {
  if (currentCount >= LIMITS.maxEvidence) return 'limit';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'empty';
  if (file.size > LIMITS.fileBytes) return 'size';
  if (!ALLOWED_MIME.includes(file.type)) return 'type';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Status rules (mirror the SQL CHECK constraints)
// ---------------------------------------------------------------------------------------------

export type StatusError = 'needs_evidence' | 'needs_reason';

export function statusBlocker(
  status: DataRoomStatus,
  item: Pick<CorporateItem, 'file_links' | 'private_files' | 'note'>,
): StatusError | null {
  if (status === 'ready' && evidenceCount(item) < 1) return 'needs_evidence';
  if (status === 'not_applicable' && !(item.note ?? '').trim()) return 'needs_reason';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Scoring (same credit table as valuation.ts: ready 1, in progress 0.4, not started 0, N/A excluded)
// ---------------------------------------------------------------------------------------------

export interface CategoryScore {
  category: DataRoomCategory;
  score: number | null;
  ready: number;
  inProgress: number;
  notStarted: number;
  notApplicable: number;
  total: number;
}

export interface Readiness {
  /** 0–100 weighted completion of applicable items; null when every item is not applicable (or there are none). */
  score: number | null;
  band: ReadinessBand | null;
  ready: number;
  inProgress: number;
  notStarted: number;
  notApplicable: number;
  total: number;
  categories: CategoryScore[];
  overdue: CorporateItem[];
}

const pct = (earned: number, possible: number): number | null => (possible === 0 ? null : Math.round((earned / possible) * 100));

/** `today` is a YYYY-MM-DD string supplied by the caller so the function stays pure and testable. */
export function isOverdue(i: Pick<CorporateItem, 'status' | 'due_on'>, today: string): boolean {
  return (i.status === 'not_started' || i.status === 'in_progress') && i.due_on !== null && i.due_on < today;
}

export function scoreCorporateDataRoom(items: readonly CorporateItem[], today: string): Readiness {
  let earned = 0;
  let possible = 0;
  const counts = { ready: 0, inProgress: 0, notStarted: 0, notApplicable: 0 };
  const per = new Map<DataRoomCategory, { earned: number; possible: number; c: typeof counts }>();
  for (const cat of DATA_ROOM_CATEGORIES) per.set(cat.key, { earned: 0, possible: 0, c: { ready: 0, inProgress: 0, notStarted: 0, notApplicable: 0 } });

  for (const i of items) {
    const bucket = per.get(i.category);
    if (!bucket) continue; // unknown category from a newer server: ignored, never throws
    if (i.status === 'not_applicable') {
      counts.notApplicable += 1;
      bucket.c.notApplicable += 1;
      continue;
    }
    const w = i.weight;
    const credit = STATUS_CREDIT[i.status] ?? 0;
    possible += w;
    earned += w * credit;
    bucket.possible += w;
    bucket.earned += w * credit;
    const key = i.status === 'ready' ? 'ready' : i.status === 'in_progress' ? 'inProgress' : 'notStarted';
    counts[key] += 1;
    bucket.c[key] += 1;
  }

  const score = pct(earned, possible);
  const categories: CategoryScore[] = DATA_ROOM_CATEGORIES.map((cat) => {
    const b = per.get(cat.key) ?? { earned: 0, possible: 0, c: { ready: 0, inProgress: 0, notStarted: 0, notApplicable: 0 } };
    return { category: cat.key, score: pct(b.earned, b.possible), ...b.c, total: b.c.ready + b.c.inProgress + b.c.notStarted + b.c.notApplicable };
  });
  return {
    score,
    band: readinessBand(score),
    ...counts,
    total: counts.ready + counts.inProgress + counts.notStarted + counts.notApplicable,
    categories,
    overdue: items.filter((i) => isOverdue(i, today)).sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? '')),
  };
}

// ---------------------------------------------------------------------------------------------
// Edit draft
// ---------------------------------------------------------------------------------------------

export interface ItemDraft {
  status: DataRoomStatus;
  ownerRole: string;
  dueOn: string;
  note: string;
}

export type DraftError = 'ownerRole' | 'dueOn' | 'note' | 'secret' | 'needs_evidence' | 'needs_reason';
export type DraftErrors = Partial<Record<keyof ItemDraft | 'status', DraftError>>;

export interface ItemPatch {
  status: DataRoomStatus;
  owner_role: string | null;
  due_on: string | null;
  note: string | null;
}

export const draftFromItem = (i: CorporateItem): ItemDraft => ({
  status: i.status,
  ownerRole: i.owner_role ?? '',
  dueOn: i.due_on ?? '',
  note: i.note ?? '',
});

export function validateDraft(
  draft: ItemDraft,
  item: Pick<CorporateItem, 'file_links' | 'private_files'>,
): { ok: true; patch: ItemPatch } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const ownerRole = draft.ownerRole.trim();
  const note = draft.note.trim();
  if (ownerRole.length > LIMITS.ownerRole) errors.ownerRole = 'ownerRole';
  if (draft.dueOn !== '' && !(/^\d{4}-\d{2}-\d{2}$/.test(draft.dueOn) && draft.dueOn >= LIMITS.minDate && !Number.isNaN(Date.parse(`${draft.dueOn}T00:00:00Z`)))) {
    errors.dueOn = 'dueOn';
  }
  if (note.length > LIMITS.note) errors.note = 'note';
  else if (looksLikeSecret(note)) errors.note = 'secret';
  const blocker = statusBlocker(draft.status, { ...item, note });
  if (blocker) errors.status = blocker;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    patch: { status: draft.status, owner_role: ownerRole || null, due_on: draft.dueOn || null, note: note || null },
  };
}

export const groupByCategory = (items: readonly CorporateItem[]): Array<{ category: DataRoomCategory; items: CorporateItem[] }> =>
  DATA_ROOM_CATEGORIES.map((c) => ({
    category: c.key,
    items: items.filter((i) => i.category === c.key).sort((a, b) => a.title.localeCompare(b.title)),
  })).filter((g) => g.items.length > 0);
