// Guards scripts/brand/domain-variants.mjs and docs/brand/domain-protection.md.
// Run: node --test scripts/brand/domain-variants.test.mjs   (no network: DNS is stubbed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDomain, generateVariants, mapLimit, parseArgs, run, splitDomain } from "./domain-variants.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const names = (opts) => generateVariants("vireek.com", opts).map((v) => v.domain);

test("splitDomain validates input", () => {
  assert.deepEqual(splitDomain("Vireek.com."), { label: "vireek", tld: "com" });
  assert.throws(() => splitDomain("nodots"));
  assert.throws(() => splitDomain("bad domain.com"));
  assert.throws(() => splitDomain("a_b.com"));
});

test("typo variants cover omission, duplication, transposition, adjacent key, hyphen", () => {
  const n = names({ types: ["typo"] });
  for (const d of ["vreek.com", "vireeek.com", "virekk.com".replace("virekk", "vireke"), "vireel.com", "vi-reek.com", "bireek.com"]) {
    assert.ok(n.includes(d), `missing ${d}`);
  }
});

test("homoglyph variants include ASCII lookalikes and punycoded IDN", () => {
  const v = generateVariants("vireek.com", { types: ["homoglyph"] });
  const n = v.map((x) => x.domain);
  assert.ok(n.includes("vlreek.com"));
  assert.ok(n.includes("v1reek.com"));
  assert.ok(n.includes("vireek.com") === false, "original must be excluded");
  const idn = v.find((x) => x.unicode && x.unicode.includes("е"));
  assert.ok(idn && idn.domain.startsWith("xn--"), "Cyrillic e variant must be punycoded");
});

test("tld and affix variants, no duplicates, never the original, all valid labels", () => {
  const all = generateVariants("vireek.com");
  const n = all.map((v) => v.domain);
  assert.ok(n.includes("vireek.net") && n.includes("vireek.io") && n.includes("vireeklogin.com") && n.includes("my-vireek.com"));
  assert.equal(new Set(n).size, n.length);
  assert.ok(!n.includes("vireek.com"));
  for (const d of n) {
    const label = d.slice(0, d.lastIndexOf("."));
    assert.match(label, /^[a-z0-9-]+$/);
    assert.ok(!label.startsWith("-") && !label.endsWith("-") && label.length <= 63, d);
  }
});

test("max caps the output and types filter works", () => {
  assert.equal(generateVariants("vireek.com", { max: 10 }).length, 10);
  assert.ok(generateVariants("vireek.com", { types: ["tld"] }).every((v) => v.type === "tld"));
});

test("parseArgs rejects bad input", () => {
  assert.throws(() => parseArgs(["--types", "nope"]));
  assert.throws(() => parseArgs(["--max", "0"]));
  assert.throws(() => parseArgs(["--domain"]));
  assert.throws(() => parseArgs(["--wat"]));
  assert.equal(parseArgs(["--check", "--all"]).all, true);
});

const stub = (map) => ({
  resolve4: async (d) => { if (map[d]?.a) return map[d].a; throw Object.assign(new Error("x"), { code: map[d] ? "ENODATA" : "ENOTFOUND" }); },
  resolve6: async (d) => { if (map[d]?.aaaa) return map[d].aaaa; throw Object.assign(new Error("x"), { code: map[d] ? "ENODATA" : "ENOTFOUND" }); },
  resolveNs: async (d) => { if (map[d]?.ns) return map[d].ns; throw Object.assign(new Error("x"), { code: map[d] ? "ENODATA" : "ENOTFOUND" }); },
  resolveMx: async (d) => { if (map[d]?.mx) return map[d].mx; throw Object.assign(new Error("x"), { code: map[d] ? "ENODATA" : "ENOTFOUND" }); },
});

test("checkDomain classifies resolves / no-records / nxdomain / error", async () => {
  const r = stub({ "a.com": { a: ["1.2.3.4"], mx: [{ exchange: "mx.a.com", priority: 10 }] }, "b.com": {} });
  const a = await checkDomain("a.com", { resolver: r });
  assert.equal(a.status, "resolves");
  assert.equal(a.hasMail, true);
  assert.equal((await checkDomain("b.com", { resolver: r })).status, "no-records");
  assert.equal((await checkDomain("c.com", { resolver: r })).status, "nxdomain");
  const boom = { ...r, resolve4: async () => { throw Object.assign(new Error("s"), { code: "ESERVFAIL" }); } };
  assert.equal((await checkDomain("c.com", { resolver: boom })).status, "error", "lookup failure must never read as 'free'");
});

test("checkDomain times out instead of hanging", async () => {
  const hang = { resolve4: () => new Promise(() => {}), resolve6: async () => { throw Object.assign(new Error(), { code: "ENOTFOUND" }); }, resolveNs: async () => { throw Object.assign(new Error(), { code: "ENOTFOUND" }); }, resolveMx: async () => { throw Object.assign(new Error(), { code: "ENOTFOUND" }); } };
  assert.equal((await checkDomain("slow.com", { resolver: hang, timeout: 20 })).status, "error");
});

test("mapLimit honours concurrency", async () => {
  let live = 0, peak = 0;
  await mapLimit([...Array(30).keys()], 5, async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 2)); live--; });
  assert.ok(peak <= 5);
});

test("run --check prints only resolving variants and a summary", async () => {
  const lines = [];
  const resolver = stub({ "vireek.com": { a: ["1.1.1.1"] }, "vireek.net": { a: ["9.9.9.9"] } });
  await run(["--check", "--types", "tld"], { resolver, log: (l) => lines.push(l) });
  assert.ok(lines.some((l) => l.startsWith("vireek.net\ttld\tresolves")));
  assert.ok(!lines.some((l) => l.startsWith("vireek.io")));
  assert.match(lines.at(-1), /^# checked \d+ variants of vireek\.com: 1 resolve/);
});

test("run --check warns when the control lookup of our own domain fails (blocked DNS)", async () => {
  const lines = [];
  await run(["--check", "--types", "tld"], { resolver: stub({}), log: (l) => lines.push(l) });
  assert.ok(lines.some((l) => l.startsWith("# WARNING: control lookup of vireek.com")));
});

const doc = resolve(root, "docs/brand/domain-protection.md");
test("domain-protection.md exists, is a fill-in template, and does not claim ownership or availability", () => {
  assert.ok(existsSync(doc), "docs/brand/domain-protection.md missing");
  const t = readFileSync(doc, "utf8");
  assert.match(t, /TODO\(owner\)/);
  assert.match(t, /scripts\/brand\/domain-variants\.mjs/);
  assert.match(t, /2FA|two-factor|MFA/i);
  assert.match(t, /registrar lock|transfer lock|clientTransferProhibited/i);
  assert.match(t, /DNSSEC/);
  assert.match(t, /RDAP|WHOIS/);
  assert.doesNotMatch(t, /\b(we|Vireek) (own|owns|have registered|has registered)\b/i, "doc must not claim domains are owned");
  assert.doesNotMatch(t, /\b(is|are) available\b/i, "doc must not claim availability");
  for (const m of t.matchAll(/`((?:scripts|docs)\/[A-Za-z0-9_./-]+\.(?:mjs|md))`/g)) assert.ok(existsSync(resolve(root, m[1])), `cited path missing: ${m[1]}`);
});
