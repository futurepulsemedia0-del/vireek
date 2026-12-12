// Pure helpers for the Voicemails inbox (no network, no React): row parsing, cursor paging, detail parsing, errors.

export const VOICEMAIL_PAGE_SIZE = 25;

export const URGENCIES = ['emergency', 'urgent', 'normal', 'low'] as const;
export type Urgency = (typeof URGENCIES)[number];
export const INTENTS = ['service_request', 'quote_request', 'scheduling', 'billing', 'complaint', 'follow_up', 'spam_sales', 'other'] as const;
export type Intent = (typeof INTENTS)[number];
export type InsightStatus = 'pending' | 'done' | 'failed' | 'skipped';

export interface VoicemailRow {
  id: string;
  callerName: string | null;
  callerPhone: string | null;
  callDatetime: string;
  durationSeconds: number | null;
  listenedAt: string | null;
  /** calls.is_emergency from the existing emergency pipeline (a fact, not an AI opinion). */
  isEmergency: boolean;
  /** Set when the audio lives in the private PBX bucket (played through pbx-actions media_url). */
  pbxVoicemailId: string | null;
  /** AI-assessed; the feed already floors this at 'emergency' when isEmergency is true. null = no insight. */
  urgency: Urgency | null;
  intent: Intent | null;
  callbackRequested: boolean | null;
  insightStatus: InsightStatus | null;
}

export interface VoicemailCursor {
  before: string;
  beforeId: string;
}

export interface VoicemailDetail {
  recordingUrl: string | null;
  transcript: string | null;
  summary: string | null;
}

export type DetailErrorKind = 'forbidden' | 'rate_limited' | 'unauthenticated' | 'unknown';

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const isTime = (v: string): boolean => Number.isFinite(Date.parse(v));
const URGENCY_SET: ReadonlySet<string> = new Set(URGENCIES);
const INTENT_SET: ReadonlySet<string> = new Set(INTENTS);
const STATUS_SET: ReadonlySet<string> = new Set(['pending', 'done', 'failed', 'skipped']);

/** Untrusted RPC payload -> rows. Malformed rows are dropped, never thrown on; unknown enum values become null. */
export function parseVoicemailRows(data: unknown): VoicemailRow[] {
  if (!Array.isArray(data)) return [];
  const out: VoicemailRow[] = [];
  for (const raw of data) {
    if (!isRec(raw)) continue;
    const id = str(raw.id);
    const at = str(raw.call_datetime);
    if (!id || !at || !isTime(at)) continue;
    const dur = raw.duration_seconds;
    const u = str(raw.urgency);
    const i = str(raw.intent);
    const s = str(raw.insight_status);
    out.push({
      id,
      callerName: str(raw.caller_name),
      callerPhone: str(raw.caller_phone),
      callDatetime: at,
      durationSeconds: typeof dur === 'number' && Number.isFinite(dur) && dur >= 0 ? Math.round(dur) : null,
      listenedAt: str(raw.listened_at),
      isEmergency: raw.is_emergency === true,
      pbxVoicemailId: str(raw.pbx_voicemail_id),
      urgency: u && URGENCY_SET.has(u) ? (u as Urgency) : null,
      intent: i && INTENT_SET.has(i) ? (i as Intent) : null,
      callbackRequested: typeof raw.callback_requested === 'boolean' ? raw.callback_requested : null,
      insightStatus: s && STATUS_SET.has(s) ? (s as InsightStatus) : null,
    });
  }
  return out;
}

/** read_voicemail_detail returns a TABLE (0 or 1 row). null = not found / not a voicemail. */
export function parseVoicemailDetail(data: unknown): VoicemailDetail | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!isRec(row)) return null;
  return { recordingUrl: str(row.recording_url), transcript: str(row.transcript), summary: str(row.summary) };
}

/** Keyset cursor for the next page, or null when the last page was not full. */
export function nextCursor(rows: readonly VoicemailRow[], pageSize: number = VOICEMAIL_PAGE_SIZE): VoicemailCursor | null {
  if (rows.length < pageSize || rows.length === 0) return null;
  const last = rows[rows.length - 1];
  return { before: last.callDatetime, beforeId: last.id };
}

/** m:ss, locale-neutral digits kept LTR by the caller. null when unknown. */
export function formatClock(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function countUnheard(rows: readonly VoicemailRow[]): number {
  return rows.reduce((n, r) => (r.listenedAt ? n : n + 1), 0);
}

/** PostgREST error -> a kind the UI can phrase. Codes come from read_voicemail_detail (42501, 28000) and sr_enforce_bulk_limit (SR429). */
export function classifyDetailError(err: { code?: unknown; message?: unknown } | null | undefined): DetailErrorKind {
  const code = typeof err?.code === 'string' ? err.code : '';
  const msg = typeof err?.message === 'string' ? err.message.toLowerCase() : '';
  if (code === '42501' || msg.includes('not permitted')) return 'forbidden';
  if (code === 'SR429' || msg.includes('rate_limited') || msg.includes('rate limit')) return 'rate_limited';
  if (code === '28000' || msg.includes('not authenticated')) return 'unauthenticated';
  return 'unknown';
}
