// Client helpers for the public "Talk to Sarah" demo: error-code mapping and the voice admission call.

const VOICE_FALLBACK_SECONDS = 120;
export const VOICE_MIN_SECONDS = 30;
export const VOICE_MAX_SECONDS = 300;

export const DEMO_MESSAGE_MAX_CHARS = 400;

const KNOWN = new Set(['rate_limited', 'daily_cap', 'stopped', 'unavailable', 'timeout', 'message_too_long']);

/** Maps a server error code to a key inside the `demo` namespace. Unknown or missing codes never show raw server text. */
export function demoErrorKey(code?: string): string {
  if (!code) return 'errors.network';
  if (KNOWN.has(code)) return `errors.${code}`;
  if (code === 'ai_unavailable') return 'errors.network';
  return 'errors.generic';
}

export function retryMinutes(seconds?: number): number {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return 1;
  return Math.max(1, Math.ceil(seconds / 60));
}

export function clampVoiceSeconds(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : VOICE_FALLBACK_SECONDS;
  return Math.min(VOICE_MAX_SECONDS, Math.max(VOICE_MIN_SECONDS, n));
}

export type VoiceGateResult =
  | { ok: true; maxDurationSeconds: number }
  | { ok: false; code: string; retryAfterSeconds?: number };

export interface VoiceGateOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  anonKey?: string;
}

/**
 * Asks the server for permission to start a voice demo call. Fails CLOSED: if the gate cannot be reached the call
 * is not started, because voice minutes cost money.
 */
export async function requestDemoVoiceSession(opts: VoiceGateOptions = {}): Promise<VoiceGateResult> {
  const baseUrl = opts.baseUrl ?? (import.meta.env.VITE_SUPABASE_URL as string);
  const anonKey = opts.anonKey ?? (import.meta.env.VITE_SUPABASE_ANON_KEY as string);
  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(`${baseUrl}/functions/v1/demo-voice-gate`, {
      method: 'POST',
      signal: opts.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anonKey}`, apikey: anonKey },
      body: '{}',
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && data?.ok === true) return { ok: true, maxDurationSeconds: clampVoiceSeconds(data.max_duration_seconds) };
    return {
      ok: false,
      code: typeof data?.code === 'string' ? data.code : 'unavailable',
      retryAfterSeconds: typeof data?.retry_after === 'number' ? data.retry_after : undefined,
    };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}
