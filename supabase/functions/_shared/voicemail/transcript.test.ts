import { describe, expect, it } from "vitest";
import { ALERT_SNIPPET_CHARS, TRANSCRIPT_MAX_CHARS, normalizeTranscript, ownerAlertText, voicemailSummary } from "./transcript";

describe("normalizeTranscript", () => {
  it("returns null for non-strings and blank text", () => {
    for (const v of [undefined, null, 42, {}, "", "   \n\t "]) expect(normalizeTranscript(v)).toBeNull();
  });
  it("strips control characters and collapses whitespace", () => {
    expect(normalizeTranscript("hi\u0000 there\u2028  friend\r\n\r\n\r\n\r\nbye")).toBe("hi there friend\n\nbye");
  });
  it("caps length at the column CHECK limit", () => {
    expect(normalizeTranscript("a".repeat(TRANSCRIPT_MAX_CHARS + 500))!.length).toBe(TRANSCRIPT_MAX_CHARS);
  });
});

describe("voicemailSummary", () => {
  it("uses the transcript when not sealed", () => expect(voicemailSummary("leak in kitchen", false)).toBe("leak in kitchen"));
  it("never exposes the transcript when sealed", () => {
    expect(voicemailSummary("leak in kitchen", true)).not.toContain("leak");
    expect(voicemailSummary(null, true)).toBe("Voicemail (transcription unavailable)");
  });
  it("has a fallback when there is no transcript", () => expect(voicemailSummary(null, false)).toBe("Voicemail (transcription unavailable)"));
});

describe("ownerAlertText", () => {
  const base = { emergency: false, caller: "+15551230000", transcript: "my basement is flooding", sealed: false };
  it("includes a bounded snippet when not sealed", () => {
    const t = ownerAlertText({ ...base, transcript: "x".repeat(1000) });
    expect(t.startsWith("New voicemail from +15551230000: ")).toBe(true);
    expect(t.length).toBe("New voicemail from +15551230000: ".length + ALERT_SNIPPET_CHARS);
  });
  it("marks emergencies and unknown callers", () => {
    expect(ownerAlertText({ ...base, emergency: true, caller: null })).toMatch(/^EMERGENCY voicemail from unknown: /);
  });
  it("omits the transcript entirely when sealed", () => {
    const t = ownerAlertText({ ...base, sealed: true });
    expect(t).not.toContain("flooding");
    expect(t).toContain("open Voicemails");
  });
  it("handles a missing transcript", () => expect(ownerAlertText({ ...base, transcript: null })).toContain("(no transcript)"));
});
