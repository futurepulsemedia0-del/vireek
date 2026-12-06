// src/lib/speakUpApi.ts
// Network layer for /speak-up. Public endpoint: no session, the reporter's credential is the access code.
// fetch (not supabase.functions.invoke) so non-2xx responses keep their JSON body. Nothing is stored in the browser.

import { buildSubmitPayload, type SpeakUpValues } from '@/lib/speakUp';

const baseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export class SpeakUpApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = 'SpeakUpApiError';
  }
}

async function call<T>(payload: Record<string, unknown>): Promise<T> {
  if (!baseUrl || !anonKey) throw new SpeakUpApiError('This form is temporarily unavailable.', 'not_configured', 503);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/functions/v1/ethics-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new SpeakUpApiError('Network error. Check your connection and try again.', 'network', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    // Two shapes: { ok:false, code, message } and the standard envelope { error:{ code, message } }.
    const code = data?.code ?? data?.error?.code ?? 'server_error';
    const message = res.status === 429
      ? 'Too many attempts. Please wait a while and try again.'
      : data?.message ?? data?.error?.message ?? 'Something went wrong. Please try again.';
    throw new SpeakUpApiError(message, code, res.status);
  }
  return data as T;
}

export interface SubmitResult { ok: true; caseRef: string; accessCode: string }
export interface StatusResult {
  ok: true; status: string; outcome: string | null; createdAt: string;
  acknowledgedAt: string | null; closedAt: string | null; feedback: string | null; feedbackAt: string | null;
}

export const fetchAvailability = async () => (await call<{ ok: true; open: boolean }>({ action: 'availability' })).open;
export const submitReport = (v: SpeakUpValues, honeypot: string) => call<SubmitResult>(buildSubmitPayload(v, honeypot));
export const fetchStatus = (caseRef: string, accessCode: string) => call<StatusResult>({ action: 'status', caseRef: caseRef.trim(), accessCode });
