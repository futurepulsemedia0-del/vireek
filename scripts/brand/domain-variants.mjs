#!/usr/bin/env node
/**
 * Vireek — lookalike-domain variant generator + DNS resolution check.
 *
 * Defensive use only: it generates typo / homoglyph / TLD-swap variants of OUR domain and does
 * read-only public DNS lookups. It never registers, buys or contacts anything.
 *
 *   node scripts/brand/domain-variants.mjs                      list variants (no network)
 *   node scripts/brand/domain-variants.mjs --check              + DNS lookups, print only names that resolve
 *   node scripts/brand/domain-variants.mjs --check --all        + print every variant with its DNS status
 *   Options: --domain vireek.com  --json  --max 3000  --concurrency 20  --timeout 4000
 *            --types typo,homoglyph,tld,affix   (default: all)
 *
 * Exit codes: 0 ok (also when lookalikes resolve — this is a report, not a gate) · 2 usage / I/O error.
 *
 * IMPORTANT: "does not resolve" is NOT "available to register". A domain can be registered and have no
 * DNS records. Confirm availability/ownership through a registrar or RDAP/WHOIS (docs/brand/domain-protection.md).
 */
import dns from "node:dns/promises";
import { domainToASCII } from "node:url";
import { pathToFileURL } from "node:url";

export const DEFAULT_DOMAIN = "vireek.com";
export const TYPES = ["typo", "homoglyph", "tld", "affix"];

// QWERTY neighbours (ASCII letters only) for adjacent-key substitutions.
const KEYBOARD = {
  q: "wa", w: "qesa", e: "wrsd", r: "etdf", t: "ryfg", y: "tugh", u: "yihj", i: "uojk", o: "ipkl", p: "ol",
  a: "qwsz", s: "awedxz", d: "serfcx", f: "drtgvc", g: "ftyhbv", h: "gyujnb", j: "huikmn", k: "jiolm", l: "kop",
  z: "asx", x: "zsdc", c: "xdfv", v: "cfgb", b: "vghn", n: "bhjm", m: "njk",
};

// Visually confusable substitutions. ASCII-only entries stay plain; Unicode entries become punycode (xn--).
const HOMOGLYPH_ASCII = { i: ["l", "1"], l: ["i", "1"], o: ["0"], e: ["3"], v: ["u"], r: ["n"], m: ["rn"], w: ["vv"], n: ["m"] };
// Cyrillic/Greek lookalikes of letters that occur in "vireek" (and common letters in future names).
const HOMOGLYPH_UNICODE = { a: ["а"], c: ["с"], e: ["е"], i: ["і"], o: ["о", "ο"], p: ["р"], s: ["ѕ"], v: ["ν"], x: ["х"], y: ["у"] };

// Suffix/prefix tricks and TLD swaps worth monitoring. A starting list — the owner decides what to register.
export const TLD_SWAPS = [
  "net", "org", "co", "io", "app", "dev", "ai", "us", "de", "eu", "uk", "ca", "info", "biz", "online", "site", "xyz",
  "cloud", "tech", "software", "services", "company", "pro", "me", "cc", "tv", "so", "tk", "top", "shop", "support",
];
export const AFFIXES = ["login", "app", "my", "get", "try", "go", "pay", "billing", "secure", "support", "help", "portal", "official", "online"];

/** Split "vireek.com" -> { label: "vireek", tld: "com" }. Supports multi-label TLDs only if passed with --domain a.b.c (last label = tld). */
export function splitDomain(domain) {
  const d = String(domain).trim().toLowerCase().replace(/\.$/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) throw new Error(`Invalid domain: ${domain}`);
  const i = d.lastIndexOf(".");
  return { label: d.slice(0, i), tld: d.slice(i + 1) };
}

const validLabel = (l) => l.length >= 1 && l.length <= 63 && !l.startsWith("-") && !l.endsWith("-") && /^[a-z0-9-]+$/.test(l);

export function typoLabels(label) {
  const out = new Set();
  for (let i = 0; i < label.length; i++) {
    out.add(label.slice(0, i) + label.slice(i + 1)); // omission
    out.add(label.slice(0, i) + label[i] + label.slice(i)); // duplication
    if (i < label.length - 1 && label[i] !== label[i + 1]) out.add(label.slice(0, i) + label[i + 1] + label[i] + label.slice(i + 2)); // transposition
    for (const k of KEYBOARD[label[i]] ?? "") out.add(label.slice(0, i) + k + label.slice(i + 1)); // adjacent key
    if (i > 0) out.add(label.slice(0, i) + "-" + label.slice(i)); // hyphen insertion
  }
  return out;
}

export function homoglyphLabels(label) {
  const out = new Set();
  for (let i = 0; i < label.length; i++) {
    for (const r of HOMOGLYPH_ASCII[label[i]] ?? []) out.add(label.slice(0, i) + r + label.slice(i + 1));
    for (const r of HOMOGLYPH_UNICODE[label[i]] ?? []) out.add(label.slice(0, i) + r + label.slice(i + 1)); // IDN, punycoded by caller
  }
  // "rn" -> "m" style collapse in the other direction (m written as rn is covered above; here: existing "rn" -> "m")
  if (label.includes("rn")) out.add(label.replace("rn", "m"));
  return out;
}

/** Variants as [{ domain, type, unicode? }]; excludes the original domain; deduped; punycode applied to IDN. */
export function generateVariants(domain = DEFAULT_DOMAIN, { types = TYPES, max = 5000 } = {}) {
  const { label, tld } = splitDomain(domain);
  const original = `${label}.${tld}`;
  const found = new Map(); // ascii domain -> { domain, type, unicode }
  const add = (lbl, t, type) => {
    const unicode = `${lbl}.${t}`;
    const ascii = domainToASCII(unicode);
    if (!ascii || ascii === original || found.has(ascii)) return;
    const asciiLabel = ascii.slice(0, ascii.lastIndexOf("."));
    if (!validLabel(asciiLabel)) return;
    found.set(ascii, { domain: ascii, type, ...(ascii !== unicode ? { unicode } : {}) });
  };
  if (types.includes("typo")) for (const l of typoLabels(label)) add(l, tld, "typo");
  if (types.includes("homoglyph")) for (const l of homoglyphLabels(label)) add(l, tld, "homoglyph");
  if (types.includes("tld")) for (const t of TLD_SWAPS) add(label, t, "tld");
  if (types.includes("affix")) {
    for (const a of AFFIXES) {
      add(`${label}${a}`, tld, "affix");
      add(`${a}${label}`, tld, "affix");
      add(`${label}-${a}`, tld, "affix");
      add(`${a}-${label}`, tld, "affix");
    }
  }
  return [...found.values()].sort((a, b) => a.type.localeCompare(b.type) || a.domain.localeCompare(b.domain)).slice(0, max);
}

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), ms))]);

/** Resolve one domain. `resolver` is injectable for tests. Status: resolves | no-records | nxdomain | error. */
export async function checkDomain(domain, { resolver = dns, timeout = 4000 } = {}) {
  const found = { a: [], aaaa: [], ns: [], mx: [] };
  let sawNx = false;
  let sawErr = null;
  const tasks = [
    ["a", () => resolver.resolve4(domain)],
    ["aaaa", () => resolver.resolve6(domain)],
    ["ns", () => resolver.resolveNs(domain)],
    ["mx", () => resolver.resolveMx(domain)],
  ];
  await Promise.all(
    tasks.map(async ([k, fn]) => {
      try {
        const r = await withTimeout(fn(), timeout);
        found[k] = k === "mx" ? r.map((x) => x.exchange) : r;
      } catch (e) {
        if (e && e.code === "ENOTFOUND") sawNx = true;
        else if (e && e.code === "ENODATA") { /* name exists, no record of this type */ }
        else sawErr = e?.code || e?.message || "error";
      }
    }),
  );
  const any = found.a.length || found.aaaa.length || found.ns.length || found.mx.length;
  if (any) return { domain, status: "resolves", ...found, hasMail: found.mx.length > 0 };
  if (sawErr) return { domain, status: "error", error: sawErr };
  return { domain, status: sawNx ? "nxdomain" : "no-records" };
}

/** Bounded-concurrency map. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

export function parseArgs(argv) {
  const o = { domain: DEFAULT_DOMAIN, check: false, all: false, json: false, max: 5000, concurrency: 20, timeout: 4000, types: TYPES };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check" || a === "--all" || a === "--json") o[a.slice(2)] = true;
    else if (["--domain", "--max", "--concurrency", "--timeout", "--types"].includes(a)) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      if (a === "--domain") o.domain = v;
      else if (a === "--types") {
        o.types = v.split(",").map((s) => s.trim()).filter(Boolean);
        const bad = o.types.filter((t) => !TYPES.includes(t));
        if (bad.length || o.types.length === 0) throw new Error(`Unknown --types: ${bad.join(",") || "(empty)"}; allowed: ${TYPES.join(",")}`);
      } else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1) throw new Error(`${a} must be a positive integer`);
        o[a.slice(2)] = n;
      }
    } else throw new Error(`Unknown argument: ${a}`);
  }
  return o;
}

export async function run(argv, { resolver = dns, log = console.log } = {}) {
  const o = parseArgs(argv);
  const variants = generateVariants(o.domain, { types: o.types, max: o.max });
  if (!o.check) {
    if (o.json) log(JSON.stringify({ domain: o.domain, count: variants.length, variants }, null, 2));
    else variants.forEach((v) => log(v.unicode ? `${v.domain}\t${v.type}\t${v.unicode}` : `${v.domain}\t${v.type}`));
    return { variants, results: null };
  }
  // Control probe: if our own domain does not resolve, this machine's DNS is blocked/broken and "nxdomain" results are meaningless.
  const control = await checkDomain(splitDomain(o.domain).label + "." + splitDomain(o.domain).tld, { resolver, timeout: o.timeout });
  const controlOk = control.status === "resolves";
  if (!controlOk && !o.json) log(`# WARNING: control lookup of ${o.domain} did not resolve (${control.status}). DNS may be blocked from here — results below are NOT reliable.`);
  const results = await mapLimit(variants, o.concurrency, async (v) => ({ ...v, ...(await checkDomain(v.domain, { resolver, timeout: o.timeout })) }));
  const shown = o.all ? results : results.filter((r) => r.status === "resolves");
  if (o.json) log(JSON.stringify({ domain: o.domain, controlResolves: controlOk, checked: results.length, resolving: results.filter((r) => r.status === "resolves").length, errors: results.filter((r) => r.status === "error").length, results: shown }, null, 2));
  else {
    shown.forEach((r) => log(`${r.domain}\t${r.type}\t${r.status}${r.hasMail ? "\tHAS-MX" : ""}`));
    log(`# checked ${results.length} variants of ${o.domain}: ${results.filter((r) => r.status === "resolves").length} resolve, ${results.filter((r) => r.status === "error").length} lookup errors (errors are NOT "free" — re-run)`);
  }
  return { variants, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).catch((e) => {
    console.error(`✖ ${e.message}`);
    process.exit(2);
  });
}
