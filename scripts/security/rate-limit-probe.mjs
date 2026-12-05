#!/usr/bin/env node
// scripts/security/rate-limit-probe.mjs  (Node >= 22.18)
// LIVE synthetic probe for rate-limited public endpoints. Not part of CI (needs network + a target you own).
//   PROBE_BASE_URL=https://<project>.supabase.co/functions/v1 node scripts/security/rate-limit-probe.mjs --confirm
// Sends limit+3 GETs per un-scoped guardPublic endpoint from ONE client and expects a 429 with Retry-After.
// Only run against staging or a window agreed with the owner: it deliberately trips production limiters.
import { readFileSync } from "node:fs";

const base = process.env.PROBE_BASE_URL;
if (!base || !process.argv.includes("--confirm")) { console.error("Set PROBE_BASE_URL and pass --confirm (this trips real rate limits)."); process.exit(2); }
const reg = JSON.parse(readFileSync(new URL("../../docs/security/rate-limit-registry.json", import.meta.url), "utf8"));
const targets = reg.limiters.filter((l) => l.mechanism === "guardPublic" && l.limit != null && !l.keyed && l.limit <= 120);
let failed = 0;
for (const t of targets) {
  let got429 = null;
  for (let i = 0; i < t.limit + 3 && !got429; i++) {
    const r = await fetch(`${base}/${t.function}`, { method: "GET", redirect: "manual" }).catch(() => null);
    if (r?.status === 429) got429 = r.headers.get("retry-after") ?? "missing";
  }
  const ok = got429 && got429 !== "missing";
  console.log(`${ok ? "PASS" : "FAIL"} ${t.function} (${t.limit}/${t.windowSeconds}s) retry-after=${got429 ?? "no 429 seen"}`);
  if (!ok) failed++;
}
process.exit(failed ? 1 : 0);
