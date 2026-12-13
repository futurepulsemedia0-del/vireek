import { describe, it, expect, vi } from "vitest";
import { buildDigestEmail, digestBackoffMinutes, planDigest, resolveDigestLanguage, type DigestDay } from "./digest.ts";
import { runDigest, type DigestPorts, type DigestTrial } from "./digestRun.ts";
import { SUPPORTED_LANGUAGES, LANGUAGE_META } from "../i18n/languages.ts";

const START = "2030-01-10T09:00:00.000Z";
const at = (days: number, hours = 0) => new Date(Date.parse(START) + days * 86_400_000 + hours * 3_600_000).toISOString();
const SITE = "https://app.vireek.com";
const counts = { callsSeen: 12, unanswered: 4, afterHours: 3, emergencies: 1, capturable: 5 };

describe("planDigest", () => {
  it("sends day 1 as soon as the trial starts, nothing before", () => {
    expect(planDigest(START, START, [], "active", false)).toEqual({ send: 1, supersede: [] });
    expect(planDigest(START, at(-1), [], "active", false)).toBeNull();
    expect(planDigest("bad", START, [], "active", false)).toBeNull();
  });
  it("sends day 3 only on day 3 and never repeats a sent day", () => {
    expect(planDigest(START, at(1, 23), [1], "active", false)).toBeNull();
    expect(planDigest(START, at(2), [1], "active", false)).toEqual({ send: 3, supersede: [] });
    expect(planDigest(START, at(2), [1, 3], "active", false)).toBeNull();
  });
  it("when several are overdue, sends only the latest and supersedes the older ones (never out of order)", () => {
    expect(planDigest(START, at(4), [], "active", false)).toEqual({ send: 3, supersede: [1] });
  });
  it("day 7 requires a completed trial AND a stored report", () => {
    expect(planDigest(START, at(6, 1), [1, 3], "active", true)).toBeNull();
    expect(planDigest(START, at(9), [1, 3], "active", true)).toBeNull();
    expect(planDigest(START, at(7, 1), [1, 3], "completed", false)).toBeNull();
    expect(planDigest(START, at(7, 1), [1, 3], "completed", true)).toEqual({ send: 7, supersede: [] });
    expect(planDigest(START, at(7, 1), [], "completed", true)).toEqual({ send: 7, supersede: [1, 3] });
    expect(planDigest(START, at(8), [1, 3, 7], "completed", true)).toBeNull();
  });
  it("never emails cancelled / went_live trials", () => {
    for (const s of ["cancelled", "went_live", "weird"]) expect(planDigest(START, at(3), [], s, true)).toBeNull();
  });
});

describe("back-off and language", () => {
  it("doubles from 30 min and caps at 12 h; junk input is safe", () => {
    expect([0, 1, 2, 3, 4, 5, 9, 40].map(digestBackoffMinutes)).toEqual([30, 60, 120, 240, 480, 720, 720, 720]);
    expect(digestBackoffMinutes(NaN)).toBe(30);
    expect(digestBackoffMinutes(-3)).toBe(30);
  });
  it("maps tags to the 9 supported languages, else English", () => {
    expect(resolveDigestLanguage("fa-IR")).toBe("fa");
    expect(resolveDigestLanguage("ZH_cn")).toBe("zh");
    expect(resolveDigestLanguage("pt-BR")).toBe("en");
    expect(resolveDigestLanguage(null)).toBe("en");
    expect(resolveDigestLanguage("")).toBe("en");
  });
});

describe("buildDigestEmail", () => {
  const est = { lowCents: 420_000, highCents: 910_000 };
  it("has complete, placeholder-free copy for all 9 languages and all 3 days", () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      for (const day of [1, 3, 7] as DigestDay[]) {
        const m = buildDigestEmail({ day, locale: lang, assistantName: "Sarah", counts, estimate: est, siteUrl: SITE });
        expect(m.lang === lang || m.lang === "en").toBe(true);
        expect(m.subject.length).toBeGreaterThan(8);
        expect(m.subject).toContain("Sarah");
        for (const part of [m.subject, m.text, m.html]) { expect(part).not.toMatch(/\{name\}|undefined|\[object/); }
        expect(m.text).toContain("/dashboard/shadow-mode");
      }
    }
  });
  it("renders right-to-left for ar and fa only", () => {
    expect(buildDigestEmail({ day: 1, locale: "ar", assistantName: "Sarah", counts, estimate: null, siteUrl: SITE }).dir).toBe("rtl");
    expect(buildDigestEmail({ day: 1, locale: "fa", assistantName: "Sarah", counts, estimate: null, siteUrl: SITE }).dir).toBe("rtl");
    for (const l of ["en", "es", "fr", "de", "zh", "ja", "hi"]) expect(buildDigestEmail({ day: 1, locale: l, assistantName: "Sarah", counts, estimate: null, siteUrl: SITE }).dir).toBe("ltr");
  });
  it("shows the estimate only on day 7 and always with the localized not-realized label", () => {
    const d1 = buildDigestEmail({ day: 1, locale: "en", assistantName: "Sarah", counts, estimate: est, siteUrl: SITE });
    const d3 = buildDigestEmail({ day: 3, locale: "en", assistantName: "Sarah", counts, estimate: est, siteUrl: SITE });
    expect(d1.text).not.toMatch(/\$4,200|Estimat/i);
    expect(d3.text).not.toMatch(/\$4,200|Estimat/i);
    for (const lang of SUPPORTED_LANGUAGES) {
      const d7 = buildDigestEmail({ day: 7, locale: lang, assistantName: "Sarah", counts, estimate: est, siteUrl: SITE });
      const fmt = (c: number) => new Intl.NumberFormat(LANGUAGE_META[lang].locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100);
      expect(d7.text).toContain(`${fmt(420_000)} – ${fmt(910_000)}`);
      expect(d7.text.split("\n").some((l) => /—/.test(l) && /(Estimate|Estimaci|Estimation|Schätzung|预估|推定|अनुमान|تقدير|برآورد)/.test(l))).toBe(true);
    }
    expect(buildDigestEmail({ day: 7, locale: "en", assistantName: "Sarah", counts, estimate: null, siteUrl: SITE }).text).not.toMatch(/Estimated revenue/);
  });
  it("adds the forwarding hint only when no call was seen and not on day 7", () => {
    const zero = { callsSeen: 0, unanswered: 0, afterHours: 0, emergencies: 0, capturable: 0 };
    expect(buildDigestEmail({ day: 1, locale: "en", assistantName: "Sarah", counts: zero, estimate: null, siteUrl: SITE }).text).toMatch(/call forwarding/);
    expect(buildDigestEmail({ day: 7, locale: "en", assistantName: "Sarah", counts: zero, estimate: null, siteUrl: SITE }).text).not.toMatch(/call forwarding/);
    expect(buildDigestEmail({ day: 1, locale: "en", assistantName: "Sarah", counts, estimate: null, siteUrl: SITE }).text).not.toMatch(/call forwarding/);
  });
  it("escapes a hostile assistant name and sanitizes junk counts", () => {
    const m = buildDigestEmail({ day: 1, locale: "en", assistantName: "<img src=x onerror=alert(1)>Sam", counts: { callsSeen: NaN, unanswered: -4, afterHours: 2.9, emergencies: Infinity, capturable: 1 }, estimate: null, siteUrl: SITE });
    expect(m.html).not.toMatch(/<img/i);
    expect(m.text).not.toMatch(/NaN|Infinity|-4/);
  });
  it("falls back to English for an unknown locale and never links off-site", () => {
    const m = buildDigestEmail({ day: 3, locale: "xx", assistantName: "Sarah", counts, estimate: null, siteUrl: SITE });
    expect(m.lang).toBe("en");
    for (const href of m.html.matchAll(/href="([^"]+)"/g)) expect(href[1].startsWith(SITE) || href[1].startsWith("mailto:") || href[1] === "#").toBe(true);
  });
});

// ---- runDigest state machine -------------------------------------------------------------------
function trial(over: Partial<DigestTrial> = {}): DigestTrial {
  return { id: "t1", user_id: "u1", status: "active", started_at: START, digests_sent: [], ...over };
}
function ports(over: Partial<DigestPorts> & { trials?: DigestTrial[] } = {}) {
  const calls = { claim: [] as unknown[], settle: [] as unknown[], log: [] as unknown[], send: [] as unknown[] };
  const p: DigestPorts = {
    listCandidates: async () => over.trials ?? [trial()],
    reportReady: async () => false,
    claim: async (...a) => { calls.claim.push(a); return true; },
    settle: async (...a) => { calls.settle.push(a); },
    loadRecipient: async () => ({ email: "owner@biz.test", language: "es" }),
    loadContent: async () => ({ assistantName: "Sarah", counts, estimate: { lowCents: 100_000, highCents: 200_000 } }),
    send: async (...a) => { calls.send.push(a); return { ok: true }; },
    log: async (...a) => { calls.log.push(a); },
    nowMs: () => 0,
    ...over,
  };
  return { p, calls };
}

describe("runDigest", () => {
  it("claims, sends once to the owner's own address in their language, then settles ok and audits", async () => {
    const { p, calls } = ports();
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r).toMatchObject({ examined: 1, sent: 1, failed: 0, skipped: 0 });
    expect(calls.claim).toEqual([["t1", 1, []]]);
    expect(calls.send).toHaveLength(1);
    expect((calls.send[0] as [string, { lang: string }])[0]).toBe("owner@biz.test");
    expect((calls.send[0] as [string, { lang: string }])[1].lang).toBe("es");
    expect(calls.settle).toEqual([["t1", 1, true]]);
    expect((calls.log[0] as unknown[])[0]).toBe("digest_sent");
  });
  it("does nothing when the claim is lost to an overlapping run (no double send)", async () => {
    const { p, calls } = ports({ claim: async () => false });
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r.sent).toBe(0);
    expect(calls.send).toHaveLength(0);
  });
  it("passes superseded days to the claim and sends only the latest", async () => {
    const { p, calls } = ports();
    await runDigest(p, at(4), SITE);
    expect(calls.claim).toEqual([["t1", 3, [1]]]);
  });
  it("day 7 is held back until the report exists, then sent with the estimate", async () => {
    const t = trial({ status: "completed", digests_sent: [1, 3] });
    const a = ports({ trials: [t], reportReady: async () => false });
    expect((await runDigest(a.p, at(8), SITE)).examined).toBe(1);
    expect(a.calls.claim).toHaveLength(0);
    const b = ports({ trials: [t], reportReady: async () => true });
    expect((await runDigest(b.p, at(8), SITE)).sent).toBe(1);
    expect((b.calls.send[0] as [string, { text: string }])[1].text).toMatch(/Estimaci/);
  });
  it("no recipient: skipped, claim kept (no hourly churn), audited, never settled as failure", async () => {
    const { p, calls } = ports({ loadRecipient: async () => null });
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r).toMatchObject({ sent: 0, skipped: 1, failed: 0 });
    expect(calls.settle).toHaveLength(0);
    expect((calls.log[0] as unknown[])[0]).toBe("digest_skipped");
  });
  it("send failure releases the claim with back-off and logs a scrubbed error", async () => {
    const { p, calls } = ports({ send: async () => ({ ok: false, error: "rejected owner@biz.test: mailbox full" }) });
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r).toMatchObject({ sent: 0, failed: 1 });
    expect(calls.settle).toEqual([["t1", 1, false]]);
    const entry = calls.log[0] as [string, unknown, { error: string }];
    expect(entry[0]).toBe("digest_failed");
    expect(entry[2].error).not.toContain("owner@biz.test");
  });
  it("content failure AFTER the claim releases it (regression: old code leaked the claim and lost the email)", async () => {
    const { p, calls } = ports({ loadContent: async () => { throw new Error("rpc timeout"); } });
    await runDigest(p, at(0, 1), SITE);
    expect(calls.settle).toEqual([["t1", 1, false]]);
    expect(calls.send).toHaveLength(0);
  });
  it("a bookkeeping error after successful delivery never releases the claim (no duplicate email)", async () => {
    const { p, calls } = ports({ settle: async (...a) => { calls.settle.push(a); throw new Error("db down"); } });
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r.sent).toBe(1);
    expect(calls.settle).toEqual([["t1", 1, true]]);
    expect(calls.send).toHaveLength(1);
  });
  it("one bad trial does not stop the others, and a time budget stops the tick cleanly", async () => {
    const trials = [trial({ id: "a" }), trial({ id: "b", user_id: "u2" })];
    let n = 0;
    const { p, calls } = ports({ trials, loadRecipient: async (u) => { if (u === "u1") throw new Error("boom"); return { email: "b@x.test", language: null }; } });
    const r = await runDigest(p, at(0, 1), SITE);
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(calls.claim).toHaveLength(2);
    const slow = ports({ trials, nowMs: () => (n++) * 40_000 });
    const r2 = await runDigest(slow.p, at(0, 1), SITE);
    expect(r2.stoppedEarly).toBe(true);
    expect(r2.examined).toBeLessThan(2);
  });
  it("is silent when nothing is due", async () => {
    const send = vi.fn();
    const { p } = ports({ trials: [trial({ digests_sent: [1] })], send: async (...a) => { send(...a); return { ok: true }; } });
    const r = await runDigest(p, at(1), SITE);
    expect(r).toMatchObject({ examined: 1, sent: 0, failed: 0, skipped: 0 });
    expect(send).not.toHaveBeenCalled();
  });
});
