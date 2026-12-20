import { describe, expect, it } from "vitest";
import {
  HUMAN_TRANSFER_REASON_MAX,
  buildHumanTransferPatch,
  humanTransferToolReply,
  isSameNumber,
  pickTransferDestination,
  sanitizeTransferReason,
} from "./humanTransfer.ts";

describe("sanitizeTransferReason", () => {
  it("returns null for non-strings and blank text", () => {
    expect(sanitizeTransferReason(undefined)).toBeNull();
    expect(sanitizeTransferReason(42)).toBeNull();
    expect(sanitizeTransferReason("  \n\t ")).toBeNull();
  });
  it("strips control characters and collapses whitespace", () => {
    expect(sanitizeTransferReason("wants\u0000 a   person\r\nnow\u007f")).toBe("wants a person now");
  });
  it("caps at 300 code points without splitting a surrogate pair", () => {
    const out = sanitizeTransferReason("😀".repeat(400)) as string;
    expect(Array.from(out).length).toBe(HUMAN_TRANSFER_REASON_MAX);
    expect(out.endsWith("😀")).toBe(true);
  });
});

describe("buildHumanTransferPatch", () => {
  it("never writes null caller fields and never touches summary", () => {
    const p = buildHumanTransferPatch({ reason: "billing", callerNumber: null, callerName: null });
    expect(p).toEqual({ human_transfer_requested: true, human_transfer_reason: "billing" });
    expect("caller_phone" in p).toBe(false);
    expect("caller_name" in p).toBe(false);
    expect("summary" in p).toBe(false);
  });
  it("includes caller fields when present and omits an empty reason", () => {
    expect(buildHumanTransferPatch({ reason: "  ", callerNumber: "+15551230000", callerName: "Ann" })).toEqual({
      human_transfer_requested: true,
      caller_phone: "+15551230000",
      caller_name: "Ann",
    });
  });
});

describe("isSameNumber", () => {
  it("compares digits only and never matches empty values", () => {
    expect(isSameNumber("+1 (555) 123-0000", "+15551230000")).toBe(true);
    expect(isSameNumber("", "")).toBe(false);
    expect(isSameNumber(null, "+15551230000")).toBe(false);
  });
});

describe("pickTransferDestination", () => {
  const rule = { kind: "human_rule" as const, number: "+15550000001" };
  const fwd = { kind: "forwarding_number" as const, number: "+15550000002" };
  it("prefers the first valid candidate in order", () => {
    expect(pickTransferDestination([rule, fwd], "+15559999999")).toEqual({ pick: { number: "+15550000001", kind: "human_rule" }, skippedSelf: false });
  });
  it("skips invalid numbers (never guesses a number)", () => {
    expect(pickTransferDestination([{ kind: "human_rule", number: "(555) 555-5555" }, fwd], null).pick?.kind).toBe("forwarding_number");
  });
  it("skips the caller's own number and reports it", () => {
    const r = pickTransferDestination([rule, fwd], "+1 555 000 0001");
    expect(r.pick?.number).toBe("+15550000002");
    expect(r.skippedSelf).toBe(true);
  });
  it("returns null when every candidate is invalid or the caller itself", () => {
    expect(pickTransferDestination([rule], "+15550000001")).toEqual({ pick: null, skippedSelf: true });
    expect(pickTransferDestination([{ kind: "forwarding_number", number: null }], null)).toEqual({ pick: null, skippedSelf: false });
  });
  it("keeps emergency ahead of the human rule when listed first", () => {
    const em = { kind: "emergency" as const, number: "+15550000003" };
    expect(pickTransferDestination([em, rule, fwd], null).pick?.kind).toBe("emergency");
  });
});

describe("humanTransferToolReply", () => {
  it("does not promise a transfer when nothing is available", () => {
    expect(humanTransferToolReply(null)).toMatch(/Do not promise a transfer/);
  });
  it("distinguishes the dedicated rule from the forwarding fallback", () => {
    expect(humanTransferToolReply({ number: "+15550000001", kind: "human_rule" })).toMatch(/live team member/);
    expect(humanTransferToolReply({ number: "+15550000002", kind: "forwarding_number" })).toMatch(/main forwarding number/);
  });
});
