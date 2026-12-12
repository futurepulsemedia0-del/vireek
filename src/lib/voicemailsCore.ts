// Pure helpers for the Voicemails inbox (no network, no React): row parsing, cursor paging, duration.

export const VOICEMAIL_PAGE_SIZE = 25;

export interface VoicemailRow {
  id: string;
  callerName: string | null;
  callerPhone: string | null;
  callDatetime: string;
  durationSeconds: number | null;
  listenedAt: string | null;
  isEmergency: boolean;
  /** Set when the audio lives in the private PBX bucket (played through pbx-actions media_url). */
  pbxVoicemailId: string | null;
}

export interface VoicemailCursor {
  before: string;
  beforeId: string;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const isTime = (v: string): boolean => Number.isFinite(Date.parse(v));

/** Untrusted RPC payload -> rows. Malformed rows are dropped, never thrown on. */
export function parseVoicemailRows(data: unknown): VoicemailRow[] {
  if (!Array.isArray(data)) return [];
  const out: VoicemailRow[] = [];
  for (const raw of data) {
    if (!isRec(raw)) continue;
    const id = str(raw.id);
    const at = str(raw.call_datetime);
    if (!id || !at || !isTime(at)) continue;
    const dur = raw.duration_seconds;
    out.push({
      id,
      callerName: str(raw.caller_name),
      callerPhone: str(raw.caller_phone),
      callDatetime: at,
      durationSeconds: typeof dur === 'number' && Number.isFinite(dur) && dur >= 0 ? Math.round(dur) : null,
      listenedAt: str(raw.listened_at),
      isEmergency: raw.is_emergency === true,
      pbxVoicemailId: str(raw.pbx_voicemail_id),
    });
  }
  return out;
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
