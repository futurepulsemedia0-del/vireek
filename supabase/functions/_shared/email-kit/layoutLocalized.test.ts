import { describe, it, expect } from "vitest";
import { renderEmail } from "./layout.ts";

const base = { subject: "S", preheader: "P", title: "T", body: "B", siteUrl: "https://app.vireek.com" } as const;
const ALL = ["en", "es", "fr", "de", "zh", "ja", "hi", "ar", "fa"];

describe("renderEmail locale handling", () => {
  it("legacy callers (no bodyIsLocalized) keep the old behaviour: only en/fa are honoured", () => {
    expect(renderEmail({ ...base, locale: "ar" }).lang).toBe("en");
    expect(renderEmail({ ...base, locale: "ar" }).dir).toBe("ltr");
    expect(renderEmail({ ...base, locale: "es" }).lang).toBe("en");
    expect(renderEmail({ ...base, locale: "fa" }).dir).toBe("rtl");
  });
  it("bodyIsLocalized honours all 9 UI languages with correct lang/dir and a translated footer", () => {
    const footers = new Set<string>();
    for (const l of ALL) {
      const m = renderEmail({ ...base, locale: l, bodyIsLocalized: true, preferencesUrl: "https://app.vireek.com/p" });
      expect(m.lang).toBe(l);
      expect(m.dir).toBe(l === "ar" || l === "fa" ? "rtl" : "ltr");
      expect(m.html).toContain(`lang="${l}"`);
      footers.add(m.text.split("\n").filter((x) => x.trim()).slice(-3).join("|"));
    }
    expect(footers.size).toBe(ALL.length); // every language has its own footer text
  });
  it("unknown locale still falls back to English even when bodyIsLocalized", () => {
    expect(renderEmail({ ...base, locale: "xx", bodyIsLocalized: true }).lang).toBe("en");
  });
});
