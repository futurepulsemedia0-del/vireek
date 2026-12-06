import { describe, expect, it } from "vitest";
import {
  CASE_REF_RE,
  ETHICS_CATEGORIES,
  ETHICS_LIMITS,
  ethicsBodySchema,
  generateAccessCode,
  handlerNoticeEmail,
  hashAccessCode,
  isReachable,
  normalizeAccessCode,
} from "./ethicsReport.ts";

const base = {
  action: "submit" as const,
  category: "data_misuse" as const,
  description: "A bulk export of customer records was run without a business reason.",
  anonymous: true,
};

describe("ethicsBodySchema: submit", () => {
  it("accepts a minimal anonymous report", () => {
    expect(ethicsBodySchema.safeParse(base).success).toBe(true);
  });

  it("accepts an identified report with an email or a phone number", () => {
    expect(ethicsBodySchema.safeParse({ ...base, anonymous: false, contact: "me@example.com" }).success).toBe(true);
    expect(ethicsBodySchema.safeParse({ ...base, anonymous: false, contact: "+49 911 1234567", name: "A. Person" }).success).toBe(true);
  });

  it("rejects contact details on an anonymous report instead of dropping them silently", () => {
    const r = ethicsBodySchema.safeParse({ ...base, contact: "me@example.com" });
    expect(r.success).toBe(false);
    const n = ethicsBodySchema.safeParse({ ...base, name: "A. Person" });
    expect(n.success).toBe(false);
  });

  it("requires a reachable contact when not anonymous", () => {
    expect(ethicsBodySchema.safeParse({ ...base, anonymous: false }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, anonymous: false, contact: "call me maybe" }).success).toBe(false);
  });

  it("rejects unknown fields, unknown categories and bad types", () => {
    expect(ethicsBodySchema.safeParse({ ...base, isAdmin: true }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, category: "gossip" }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, anonymous: "yes" }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, description: 42 }).success).toBe(false);
  });

  it("enforces the same length bounds as the database CHECK constraints", () => {
    expect(ethicsBodySchema.safeParse({ ...base, description: "x".repeat(ETHICS_LIMITS.descriptionMin - 1) }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, description: "x".repeat(ETHICS_LIMITS.descriptionMin) }).success).toBe(true);
    expect(ethicsBodySchema.safeParse({ ...base, description: "x".repeat(ETHICS_LIMITS.descriptionMax) }).success).toBe(true);
    expect(ethicsBodySchema.safeParse({ ...base, description: "x".repeat(ETHICS_LIMITS.descriptionMax + 1) }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, peopleInvolved: "x".repeat(ETHICS_LIMITS.peopleMax + 1) }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ ...base, occurredWhen: "x".repeat(ETHICS_LIMITS.whenMax + 1) }).success).toBe(false);
  });

  it("trims input, so padding cannot satisfy the minimum length", () => {
    expect(ethicsBodySchema.safeParse({ ...base, description: `   ${"x".repeat(10)}   ` }).success).toBe(false);
  });

  it("keeps the category list in step with the migration", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    // Vitest runs from the repository root (jsdom: import.meta.url is not a file URL here).
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/20290315000000_ethics_reports.sql"), "utf8");
    const m = sql.match(/category\s+text NOT NULL CHECK \(category IN \(([\s\S]*?)\)\)/);
    expect(m).not.toBeNull();
    const inSql = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect([...inSql].sort()).toEqual([...ETHICS_CATEGORIES].sort());
  });
});

describe("ethicsBodySchema: status and availability", () => {
  it("normalises the case reference and requires its shape", () => {
    const r = ethicsBodySchema.safeParse({ action: "status", caseRef: " su-0a1b2c3d ", accessCode: "abcd" });
    expect(r.success).toBe(true);
    if (r.success && r.data.action === "status") expect(r.data.caseRef).toBe("SU-0A1B2C3D");
    expect(ethicsBodySchema.safeParse({ action: "status", caseRef: "SU-123", accessCode: "x" }).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ action: "status", caseRef: "SU-0A1B2C3D" }).success).toBe(false);
  });

  it("availability takes no input", () => {
    expect(ethicsBodySchema.safeParse({ action: "availability" }).success).toBe(true);
    expect(ethicsBodySchema.safeParse({ action: "availability", extra: 1 }).success).toBe(false);
  });

  it("rejects a missing or unknown action", () => {
    expect(ethicsBodySchema.safeParse({}).success).toBe(false);
    expect(ethicsBodySchema.safeParse({ action: "delete" }).success).toBe(false);
    expect(ethicsBodySchema.safeParse(null).success).toBe(false);
    expect(ethicsBodySchema.safeParse("submit").success).toBe(false);
  });
});

describe("contact check", () => {
  it.each([["a@b.co", true], ["x y@b.co", false], ["+1 (555) 010-9999", true], ["12", false], ["a@b", false]])("%s -> %s", (v, ok) => {
    expect(isReachable(v)).toBe(ok);
  });
});

describe("access code", () => {
  it("has 100 bits in a typeable shape and never uses look-alike characters", () => {
    const code = generateAccessCode();
    expect(code).toMatch(/^([A-HJ-NP-Z2-9]{4}-){4}[A-HJ-NP-Z2-9]{4}$/);
    expect(code).not.toMatch(/[01OI]/);
  });

  it("maps every byte value uniformly onto the alphabet (no modulo bias)", () => {
    const counts = new Map<string, number>();
    for (let b = 0; b < 256; b++) {
      const c = generateAccessCode(() => new Uint8Array(20).fill(b)).replace(/-/g, "")[0];
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    expect(counts.size).toBe(32);
    expect(new Set(counts.values())).toEqual(new Set([8]));
  });

  it("is different every time", () => {
    const set = new Set(Array.from({ length: 200 }, () => generateAccessCode()));
    expect(set.size).toBe(200);
  });

  it("normalises typed input and rejects anything that cannot be a code", () => {
    const code = generateAccessCode();
    expect(normalizeAccessCode(code.toLowerCase())).toBe(code.replace(/-/g, ""));
    expect(normalizeAccessCode(`  ${code.replace(/-/g, " ")}  `)).toBe(code.replace(/-/g, ""));
    expect(normalizeAccessCode("short")).toBeNull();
    expect(normalizeAccessCode("0".repeat(20))).toBeNull(); // 0 is not in the alphabet
    expect(normalizeAccessCode(`${code}X`)).toBeNull();
  });

  it("hashes to 64 hex characters, deterministically, and differently per code", async () => {
    const a = await hashAccessCode("A".repeat(20));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashAccessCode("A".repeat(20))).toBe(a);
    expect(await hashAccessCode("B".repeat(20))).not.toBe(a);
  });
});

describe("handler notice", () => {
  it("names the case but carries no report content", () => {
    const m = handlerNoticeEmail("SU-0A1B2C3D");
    expect(m.text).toContain("SU-0A1B2C3D");
    expect(m.html).toContain("SU-0A1B2C3D");
    expect(m.subject.toLowerCase()).not.toContain("su-0a1b2c3d");
  });
  it("case reference shape matches the database CHECK", () => {
    expect(CASE_REF_RE.test("SU-0A1B2C3D")).toBe(true);
    expect(CASE_REF_RE.test("su-0a1b2c3d")).toBe(false);
  });
});
