// supabase/functions/_shared/voicemail/transcript.ts
//
// Pure helpers for voicemail transcripts (no Deno / no network), shared by pbx-voice and voice-front-door.
// Twilio's transcript text is untrusted caller content: normalise it once, and never let it leave the
// platform in plaintext for a tenant whose seal policy covers transcripts.

export const TRANSCRIPT_MAX_CHARS = 20_000; // matches pbx_voicemails.transcript CHECK (<= 20000)
export const ALERT_SNIPPET_CHARS = 220;

// C0/C1 control characters except \t \n; Unicode line/paragraph separators.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/g;

/** Untrusted provider text -> clean text, or null when there is nothing usable. */
export function normalizeTranscript(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(CONTROL, " ").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return null;
  return text.length > TRANSCRIPT_MAX_CHARS ? text.slice(0, TRANSCRIPT_MAX_CHARS) : text;
}

/** Value stored in calls.summary. A sealed tenant never gets transcript text here. */
export function voicemailSummary(transcript: string | null, sealed: boolean): string {
  if (sealed) return transcript ? "Voicemail (transcript sealed)" : "Voicemail (transcription unavailable)";
  return transcript ?? "Voicemail (transcription unavailable)";
}

export interface OwnerAlertInput {
  emergency: boolean;
  caller: string | null;
  transcript: string | null;
  sealed: boolean;
}

/** Owner notification text (SMS / in-app). Sealed tenants get no transcript content at all. */
export function ownerAlertText(i: OwnerAlertInput): string {
  const head = `${i.emergency ? "EMERGENCY voicemail" : "New voicemail"} from ${i.caller ?? "unknown"}`;
  if (i.sealed) return `${head}: open Voicemails in the dashboard to read it.`;
  const body = i.transcript ? i.transcript.replace(/\s+/g, " ").slice(0, ALERT_SNIPPET_CHARS) : "(no transcript)";
  return `${head}: ${body}`;
}
