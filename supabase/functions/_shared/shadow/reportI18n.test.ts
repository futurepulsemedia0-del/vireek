import { describe, it, expect } from "vitest";
import { buildReportPayload, buildReportPdf, renderReportHtml, tr, type ReportCounts } from "./report.ts";
import { EXTRA_STRINGS, REPORT_LOCALES, localizeNote, localizedFormula, pdfLocale, resolveReportLocale } from "./reportLocales.ts";

const counts: ReportCounts = { callsSeen: 40, analyzed: 36, unanswered: 12, slowAnswers: 3, afterHours: 9, emergencies: 2, capturable: 10, reviewed: 20, approved: 17, blockedConsent: 2, noTranscript: 3 };
const payload = () => buildReportPayload({
  nowIso: "2028-04-08T09:00:00.000Z",
  trial: { startedAt: "2028-04-01T09:00:00.000Z", endsAt: "2028-04-08T09:00:00.000Z", timezone: "America/Chicago", setup: { forwarding: true, hours: true, emergency_rules: false, test_call: false } },
  counts, avgTicketCents: 45_000, closeRate: 0.25,
  capturableCards: Array.from({ length: 10 }, () => ({ wouldBook: true, capturable: true })),
  emergencyCardsReviewed: 2, emergencyCardsApproved: 2, reviews: [], openCritical: 0,
});

const KEYS = ["title", "sub", "seen", "unanswered", "afterHours", "emergencies", "capture", "est", "readiness", "mistakes", "none", "fixed", "open", "formula", "checklist",
  "forwarding", "hours", "emergency_rules", "test_call", "notScored", "noTicket", "done", "todo", "point", "generated", "count", "category", "status", "fix",
  "estimateLabel", "note0", "noteBlocked", "noteNoTranscript", "avgTicket", "closeRate", "critical", "formulaText"];

// Words that are legitimately identical to English in that language.
const COGNATES = new Set(["de.status"]);

describe("report locales", () => {
  it("resolves tags and falls back to English", () => {
    expect(resolveReportLocale("fa-IR")).toBe("fa");
    expect(resolveReportLocale("zh_CN")).toBe("zh");
    expect(resolveReportLocale("pt")).toBe("en");
    expect(resolveReportLocale(null)).toBe("en");
  });
  it("every locale has every key (no fall-through to English or to the raw key) and keeps placeholders", () => {
    for (const l of REPORT_LOCALES) {
      for (const k of KEYS) {
        const v = tr(l, k);
        if (l !== "en") expect(v, `${l}.${k}`).not.toBe(k);
        expect(v.trim().length, `${l}.${k}`).toBeGreaterThan(0);
        if (l !== "en" && !COGNATES.has(`${l}.${k}`)) expect(v, `${l}.${k} must be translated`).not.toBe(tr("en", k));
      }
      expect(tr(l, "noteBlocked")).toContain("{n}");
      expect(tr(l, "noteNoTranscript")).toContain("{n}");
    }
    const sets = ["fr", "de", "zh", "ja", "hi", "ar", "fa"].map((l) => Object.keys(EXTRA_STRINGS[l]).sort().join(","));
    expect(new Set(sets).size).toBe(1);
  });
  it("the English output is unchanged for the original wording", () => {
    expect(tr("en", "estimateLabel")).toBe("Estimate — not realized revenue");
    expect(localizeNote("anything", "en")).toBe("anything");
  });
  it("translates payload notes and formula by shape, passes unknown text through, never trusts the count", () => {
    const p = payload();
    for (const l of REPORT_LOCALES.filter((x) => x !== "en")) {
      expect(localizeNote(p.notes[0], l)).toBe(tr(l, "note0"));
      expect(localizeNote(p.notes[1], l)).toContain("2");
      expect(localizeNote(p.notes[1], l)).not.toContain("{n}");
      expect(localizeNote(p.notes[2], l)).toContain("3");
      expect(localizedFormula(p.estimate.formula, l)).toBe(tr(l, "formulaText"));
    }
    expect(localizeNote("custom owner note", "fr")).toBe("custom owner note");
    expect(localizeNote("99999999 call(s) were not analysed because consent requirements were not met.", "fr")).toContain("99999999 call(s) were not analysed");
    expect(localizedFormula("something else", "fr")).toBe("something else");
  });
});

describe("renderReportHtml in 9 languages", () => {
  it("sets lang, dir, translated title, translated estimate label next to every money figure", () => {
    const p = payload();
    for (const l of REPORT_LOCALES) {
      const html = renderReportHtml(p, { companyName: "Acme", locale: l });
      expect(html).toContain(`<html lang="${l}"`);
      expect(html.includes('dir="rtl"')).toBe(l === "ar" || l === "fa");
      expect(html).toContain(tr(l, "title"));
      expect(html).toContain(`(${tr(l, "estimateLabel")})`);
      expect(html).toContain(tr(l, "avgTicket"));
      expect(html).not.toMatch(/\bundefined\b|\[object/);
      if (l !== "en") expect(html).not.toContain("projections from calls observed in Shadow Mode");
    }
  });
  it("still escapes hostile company names in every locale", () => {
    for (const l of REPORT_LOCALES) expect(renderReportHtml(payload(), { companyName: "<script>x</script>", locale: l })).not.toContain("<script>x");
  });
});

describe("buildReportPdf", () => {
  const run = (locale: string) => {
    const texts: string[] = [];
    class FakePdf { setFont() {} setFontSize() {} addPage() {} splitTextToSize(s: string) { return [s]; } text(s: string) { texts.push(s); } output() { return new ArrayBuffer(4); } }
    buildReportPdf(FakePdf as never, payload(), { locale });
    return texts.join("\n");
  };
  it("is translated for the Latin-script locales", () => {
    expect(run("fr")).toContain("Preuve de valeur");
    expect(run("de")).toContain("Wertnachweis");
    expect(run("es")).toContain("Prueba de valor");
  });
  it("falls back to English (never boxes) for scripts jsPDF's built-in fonts cannot draw", () => {
    for (const l of ["zh", "ja", "hi", "ar", "fa"]) {
      const t = run(l);
      expect(t).toContain("Proof of Value");
      expect(t).not.toMatch(/[\u0600-\u06ff\u0900-\u097f\u3040-\u30ff\u4e00-\u9fff]/);
      expect(pdfLocale(resolveReportLocale(l))).toBe("en");
    }
  });
});
