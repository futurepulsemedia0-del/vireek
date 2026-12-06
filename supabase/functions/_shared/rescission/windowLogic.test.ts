import { describe, expect, it } from "vitest";
import {
  displayState, hoursRemaining, isCancellationTimely, isWellFormedToken, isWorkBlocked, newToken, noticeComplete,
  noticeWasLate, pickGoverningRescission, renderNoticeText, sha256Hex, type WindowLike,
} from "./windowLogic.ts";
import { evaluate } from "../compliance-rules/engine.ts";
import { SEED_EFFECTIVE_FROM, SEED_RULES } from "../compliance-rules/seedRules.ts";
import type { Finding, RuleVersion } from "../compliance-rules/types.ts";

const CLOSES = "2026-03-06T05:00:00.000Z"; // start of the day after the deadline, New York wall time
const base: WindowLike = { status: "open", closesAt: CLOSES, noticeDeliveredAt: "2026-03-02T15:00:00.000Z", workHold: true };

function finding(over: Partial<Finding>): Finding {
  return {
    versionId: "v1", ruleKey: "right-of-rescission", packSlug: "us-federal", jurisdiction: "US", kind: "rescission",
    severity: "require", status: "action", title: "t", message: "The customer may cancel without penalty until the end of 2026-03-05.",
    explanation: "", sourceRefs: [], version: 1, effectiveFrom: "2020-01-01", effectiveTo: null, ...over,
  };
}

describe("renderNoticeText", () => {
  const tpl = "Dear {{customer_name}}, you signed on {{sale_date}} and may cancel until {{ deadline_date }}.";
  it("fills every placeholder", () => {
    const r = renderNoticeText(tpl, { customer_name: "Ana", sale_date: "2026-03-02", deadline_date: "2026-03-05" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).toBe("Dear Ana, you signed on 2026-03-02 and may cancel until 2026-03-05.");
  });
  it("refuses to print a blank where a value belongs", () => {
    const r = renderNoticeText(tpl, { customer_name: "Ana", sale_date: "  ", deadline_date: "2026-03-05" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("MISSING_VALUE");
      expect(r.detail).toEqual(["sale_date"]);
    }
  });
  it("rejects unknown and malformed placeholders instead of leaving them in the output", () => {
    const a = renderNoticeText("Hi {{secret_key}}", {});
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.reason).toBe("UNKNOWN_PLACEHOLDER");
    const b = renderNoticeText("Hi {{customer_name", { customer_name: "Ana" });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.reason).toBe("UNKNOWN_PLACEHOLDER");
  });
  it("rejects empty and oversized templates", () => {
    const empty = renderNoticeText("   ", {});
    expect(!empty.ok && empty.reason).toBe("TEMPLATE_EMPTY");
    const big = renderNoticeText("x".repeat(20_001), {});
    expect(!big.ok && big.reason).toBe("TEMPLATE_TOO_LONG");
  });
  it("neutralises control characters and caps value length (values are data, never markup)", () => {
    const r = renderNoticeText("{{customer_name}}", { customer_name: "A\u0000B\nC" + "z".repeat(500) });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.text.includes("\u0000")).toBe(false);
      expect(r.text.includes("\n")).toBe(false);
      expect(r.text.length <= 300).toBe(true);
    }
  });
  it("does not re-expand placeholders found inside a value", () => {
    const r = renderNoticeText("{{customer_name}} {{sale_date}}", { customer_name: "{{sale_date}}", sale_date: "2026-03-02" });
    expect(r.ok && r.text).toBe("{{sale_date}} 2026-03-02");
  });
});

describe("displayState / work hold", () => {
  it("is open before the close instant and closed from the close instant on", () => {
    expect(displayState(base, new Date("2026-03-06T04:59:59.999Z"))).toBe("open");
    expect(displayState(base, new Date(CLOSES))).toBe("closed");
  });
  it("flags a window that ran out with no notice recorded", () => {
    expect(displayState({ status: "pending_notice", closesAt: CLOSES }, new Date("2026-03-07T00:00:00Z"))).toBe("notice_overdue");
    expect(displayState({ status: "pending_notice", closesAt: CLOSES }, new Date("2026-03-01T00:00:00Z"))).toBe("pending_notice");
  });
  it("never reopens a terminal state", () => {
    for (const status of ["cancelled", "waived", "closed"] as const) {
      expect(displayState({ status, closesAt: CLOSES }, new Date("2026-01-01T00:00:00Z"))).toBe(status);
    }
  });
  it("holds work until the notice is recorded and the window ends", () => {
    expect(isWorkBlocked({ ...base, status: "pending_notice", noticeDeliveredAt: null }, new Date("2026-03-20T00:00:00Z"))).toBe(true);
    expect(isWorkBlocked(base, new Date("2026-03-04T00:00:00Z"))).toBe(true);
    expect(isWorkBlocked(base, new Date(CLOSES))).toBe(false);
    expect(isWorkBlocked({ ...base, workHold: false }, new Date("2026-03-04T00:00:00Z"))).toBe(false);
    expect(isWorkBlocked({ ...base, status: "cancelled" }, new Date("2026-03-04T00:00:00Z"))).toBe(false);
    expect(isWorkBlocked({ ...base, status: "waived" }, new Date("2026-03-04T00:00:00Z"))).toBe(false);
  });
});

describe("isCancellationTimely (mirrors rescission_is_timely in SQL)", () => {
  it("accepts anything sent before the window closes", () => {
    expect(isCancellationTimely("2026-03-06T04:59:59Z", base)).toBe(true);
  });
  it("rejects a late request when the notice was delivered in time", () => {
    expect(isCancellationTimely("2026-03-06T05:00:00Z", base)).toBe(false);
  });
  it("treats a late request as timely when the notice never arrived", () => {
    expect(isCancellationTimely("2026-04-01T00:00:00Z", { closesAt: CLOSES, noticeDeliveredAt: null })).toBe(true);
  });
  it("treats a late request as timely when the notice itself was late", () => {
    const w = { closesAt: CLOSES, noticeDeliveredAt: "2026-03-10T12:00:00Z" };
    expect(noticeWasLate(w)).toBe(true);
    expect(isCancellationTimely("2026-03-11T00:00:00Z", w)).toBe(true);
  });
  it("fails closed on garbage input", () => {
    expect(isCancellationTimely("not-a-date", base)).toBe(false);
  });
});

describe("misc helpers", () => {
  it("noticeComplete needs every required copy", () => {
    expect(noticeComplete(2, 2)).toBe(true);
    expect(noticeComplete(1, 2)).toBe(false);
    expect(noticeComplete(1, 0)).toBe(false);
    expect(noticeComplete(1.5, 1)).toBe(false);
  });
  it("hoursRemaining floors and returns null once closed", () => {
    expect(hoursRemaining(CLOSES, new Date("2026-03-06T02:30:00Z"))).toBe(2);
    expect(hoursRemaining(CLOSES, new Date(CLOSES))).toBeNull();
  });
  it("tokens are 32+ url-safe chars, unique, and hash to 64 hex chars", async () => {
    const a = newToken();
    const b = newToken();
    expect(isWellFormedToken(a)).toBe(true);
    expect(a === b).toBe(false);
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken("a".repeat(40) + "/")).toBe(false);
    expect(isWellFormedToken(undefined)).toBe(false);
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("pickGoverningRescission against the REAL engine and seed rules", () => {
  const versions: RuleVersion[] = SEED_RULES.map((r, i) => ({
    id: `seed-${i}`, packSlug: r.packSlug, ruleKey: r.ruleKey, version: 1, jurisdiction: r.jurisdiction, kind: r.kind, severity: r.severity,
    appliesTo: r.appliesTo, title: r.title, ownerExplanation: r.ownerExplanation, params: r.params, sourceRefs: r.sourceRefs,
    status: "approved", effectiveFrom: SEED_EFFECTIVE_FROM, effectiveTo: null,
  }));
  const run = (state: string, extra: Record<string, unknown> = {}) =>
    evaluate(
      {
        surface: "contract", at: new Date("2027-03-01T15:00:00Z"), businessState: state, counterpartyState: state, businessTimezone: "America/Chicago",
        document: { saleLocation: "customer_home", totalCents: 500_000, signedAt: new Date("2027-03-01T15:00:00Z"), ...extra },
      },
      versions,
    );

  it("a Texas in-home sale yields a deadline and a governing rule that names it", () => {
    const res = run("TX");
    expect(res.rescissionDeadline).not.toBeNull();
    const gov = pickGoverningRescission(res.findings, res.rescissionDeadline);
    expect(gov).not.toBeNull();
    expect(gov!.kind).toBe("rescission");
    expect(gov!.message.includes(res.rescissionDeadline!)).toBe(true);
    expect(gov!.jurisdiction).toBe("US-TX");
  });
  it("a sale on business premises has no window and no governing rule", () => {
    const res = run("TX", { saleLocation: "business_premises" });
    expect(res.rescissionDeadline).toBeNull();
    expect(pickGoverningRescission(res.findings, res.rescissionDeadline)).toBeNull();
  });
  it("returns null for a malformed deadline instead of guessing", () => {
    expect(pickGoverningRescission([finding({})], "05/03/2026")).toBeNull();
    expect(pickGoverningRescission([finding({})], null)).toBeNull();
  });
  it("prefers the state rule over the federal one when both name the same date", () => {
    const gov = pickGoverningRescission(
      [finding({ jurisdiction: "US", versionId: "fed" }), finding({ jurisdiction: "US-CA", versionId: "ca" })],
      "2026-03-05",
    );
    expect(gov!.versionId).toBe("ca");
  });
});
