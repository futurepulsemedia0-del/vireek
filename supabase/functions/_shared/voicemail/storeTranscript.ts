// supabase/functions/_shared/voicemail/storeTranscript.ts
//
// One place that decides how a voicemail transcript is written to calls.transcript, shared by pbx-voice and
// voice-front-door. Fail-closed: for a tenant whose seal policy covers transcripts, plaintext is NEVER written;
// if sealing fails the unavailable marker is stored instead.

export interface StoreTranscriptDeps {
  sealed: boolean;
  text: string;
  /** Returns the sealed value (e.g. "sealed://…"). May throw. */
  seal(value: string): Promise<string>;
  /** Writes the final value to calls.transcript for this tenant/row. Should throw on a database error. */
  write(value: string): Promise<void>;
  unavailableMarker: string;
  onSealFailure(e: unknown): void;
}

export type StoreTranscriptOutcome = "plain" | "sealed" | "sealed_unavailable";

export async function storeCallTranscript(d: StoreTranscriptDeps): Promise<StoreTranscriptOutcome> {
  if (!d.sealed) {
    await d.write(d.text);
    return "plain";
  }
  let sealedValue: string;
  try {
    sealedValue = await d.seal(d.text);
  } catch (e) {
    d.onSealFailure(e);
    await d.write(d.unavailableMarker);
    return "sealed_unavailable";
  }
  await d.write(sealedValue);
  return "sealed";
}
