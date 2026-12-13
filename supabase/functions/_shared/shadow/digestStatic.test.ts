// Static guarantees for the Shadow Mode digest (read source files; do not execute edge functions).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(`${process.cwd()}/${p}`, "utf8");
const FORBIDDEN_IMPORT = /(notify\/deliver|\/dispatch\/|\/booking\/|vapi|\/pbx\/|twilio|sms-send|email-send|outbound|dialer|call-bridge|live-calls|\/pci\/|speed-to-lead|followup|rich-send|whatsapp|messenger)/i;
const importsOf = (src: string) => [...src.matchAll(/(?:import|from)\s*(?:[^'"]*?\s)?["']([^"']+)["']/g)].map((m) => m[1]);

describe("shadow-digest wiring", () => {
  const idx = read("supabase/functions/shadow-digest/index.ts");
  it("claims and settles only through the service-role RPCs, never by writing digests_sent directly", () => {
    expect(idx).toContain('rpc("shadow_digest_claim"');
    expect(idx).toContain('rpc("shadow_digest_settle"');
    expect(idx).not.toMatch(/digests_sent\s*:/);
    expect(idx).not.toMatch(/\.update\(/);
  });
  it("still requires the cron secret (constant-time) before touching data", () => {
    const secretCheck = idx.indexOf("timingSafeEqualStr(provided, secret)");
    expect(secretCheck).toBeGreaterThan(-1);
    expect(secretCheck).toBeLessThan(idx.indexOf("createClient("));
  });
  it("candidate query is bounded and excludes finished / backed-off trials", () => {
    expect(idx).toContain('.not("digests_sent", "cs", "{1,3,7}")');
    expect(idx).toContain(".lt(\"digest_attempts\", DIGEST_MAX_ATTEMPTS)");
    expect(idx).toContain("digest_retry_at");
    expect(idx).toMatch(/\.limit\(limit\)/);
  });
  it("recipient is the owner's own profile address, validated before use; no caller data is read", () => {
    expect(idx).toContain('from("profiles")');
    expect(idx).toContain("EMAIL_RE");
    expect(idx).not.toMatch(/caller_phone|from_number|pbx_calls/);
  });
  it("digest modules import no telephony / SMS / dispatch code and make no network call", () => {
    for (const f of ["digest.ts", "digestRun.ts"]) {
      const src = read(`supabase/functions/_shared/shadow/${f}`);
      expect(importsOf(src).filter((i) => FORBIDDEN_IMPORT.test(i))).toEqual([]);
      expect(src).not.toMatch(/\bfetch\(|api\.resend\.com|Deno\./);
    }
    expect(importsOf(idx).filter((i) => FORBIDDEN_IMPORT.test(i))).toEqual([]);
  });
});

describe("digest hardening migration", () => {
  const sql = read("supabase/migrations/20290404000000_shadow_digest_hardening.sql").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");
  it("pins search_path on every SECURITY DEFINER function and limits them to service_role", () => {
    const defs = sql.split(/CREATE OR REPLACE FUNCTION/).slice(1);
    expect(defs.length).toBe(2);
    for (const d of defs) { expect(d).toMatch(/SECURITY DEFINER/); expect(d).toMatch(/SET search_path = public/); }
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.shadow_digest_claim\(uuid, integer, integer\[\]\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.shadow_digest_settle\(uuid, integer, boolean\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.shadow_digest_claim\(uuid, integer, integer\[\]\) TO service_role/);
    expect(sql).not.toMatch(/GRANT[^;]*TO\s+(authenticated|anon|PUBLIC)/i);
  });
  it("is additive: no table drop, no policy or grant change for tenants", () => {
    expect(sql).not.toMatch(/\b(DROP TABLE|DROP COLUMN|TRUNCATE|ALTER COLUMN)\b/i);
    expect(sql).not.toMatch(/CREATE POLICY|ALTER POLICY/i);
  });
});
