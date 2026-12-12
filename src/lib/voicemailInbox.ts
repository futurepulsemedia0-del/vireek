// Pure logic for the Voicemails inbox (no I/O). Data comes from the list_voicemail_inbox RPC.

export type VoicemailSource = 'pbx' | 'legacy';
export type TranscriptStatus = 'pending' | 'completed' | 'failed' | 'unavailable';

export interface VoicemailItem {
  id: string;
  source: VoicemailSource;
  callerPhone: string | null;
  callerName: string | null;
  receivedAt: string;
  durationSeconds: number | null;
  listenedAt: string | null;
  /** null for legacy rows: their transcript state is only known after the logged read. */
  transcriptStatus: TranscriptStatus | null;
  /** null = unknown (legacy rows: the recording URL is only revealed by the logged read). */
  hasAudio: boolean | null;
}

export interface InboxCursor {
  before: string;
  beforeId: string;
}

export const PAGE_SIZE = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: readonly string[] = ['pending', 'completed', 'failed', 'unavailable'];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null;
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const isIso = (v: string): boolean => Number.isFinite(Date.parse(v));

export const itemKey = (v: Pick<VoicemailItem, 'source' | 'id'>): string => `${v.source}:${v.id}`;

/** Validates RPC rows; malformed rows are dropped, duplicates (same source + id) keep the first. */
export function parseInboxRows(data: unknown): VoicemailItem[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: VoicemailItem[] = [];
  for (const r of data) {
    if (!isRec(r)) continue;
    const id = str(r.id);
    const source = r.source === 'pbx' || r.source === 'legacy' ? r.source : null;
    const receivedAt = str(r.received_at);
    if (!id || !UUID.test(id) || !source || !receivedAt || !isIso(receivedAt)) continue;
    const key = `${source}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const listened = str(r.listened_at);
    const status = str(r.transcript_status);
    out.push({
      id,
      source,
      callerPhone: str(r.caller_phone),
      callerName: str(r.caller_name),
      receivedAt,
      durationSeconds: typeof r.duration_seconds === 'number' && r.duration_seconds >= 0 ? Math.floor(r.duration_seconds) : null,
      listenedAt: listened && isIso(listened) ? listened : null,
      transcriptStatus: status && STATUSES.includes(status) ? (status as TranscriptStatus) : null,
      hasAudio: typeof r.has_audio === 'boolean' ? r.has_audio : null,
    });
  }
  return out;
}

/** Appends a page without duplicating items already shown (e.g. after a refresh race). */
export function mergePage(existing: readonly VoicemailItem[], incoming: readonly VoicemailItem[]): VoicemailItem[] {
  const seen = new Set(existing.map(itemKey));
  const out = existing.slice();
  for (const v of incoming) {
    const k = itemKey(v);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  }
  return out;
}

/** Cursor for the next page, or null when the last page was short (nothing more to load). */
export function nextCursor(page: readonly VoicemailItem[], pageSize: number = PAGE_SIZE): InboxCursor | null {
  if (page.length < pageSize) return null;
  const last = page[page.length - 1];
  return { before: last.receivedAt, beforeId: last.id };
}

export function setListened(items: readonly VoicemailItem[], key: string, listenedAt: string | null): VoicemailItem[] {
  return items.map((v) => (itemKey(v) === key ? { ...v, listenedAt } : v));
}

export const unheardIn = (items: readonly VoicemailItem[]): number => items.filter((v) => v.listenedAt === null).length;

/** m:ss, language-neutral. Unknown / zero duration renders as an em dash. */
export function formatClock(seconds: number | null): string {
  if (!seconds || seconds < 0) return '—';
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Whether the transcript control makes sense for this item. */
export function transcriptAvailable(v: Pick<VoicemailItem, 'source' | 'transcriptStatus'>): boolean {
  return v.source === 'legacy' ? true : v.transcriptStatus === 'completed';
}
