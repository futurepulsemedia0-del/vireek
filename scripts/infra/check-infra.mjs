#!/usr/bin/env node
/**
 * Vireek — static guard for infra/terraform (no Terraform binary, no network, no credentials).
 *
 *   node scripts/infra/check-infra.mjs           exit 1 on any violation
 *
 * Rules (each one is a promise made in infra/README.md):
 *   R1  every variable whose name looks like a credential is `sensitive = true` and has no real default
 *   R2  no state, plan, or non-example variable files inside infra/
 *   R3  no workflow runs `terraform apply`, `destroy`, `import`, `state`, or uses `-auto-approve`
 *   R4  no credential-looking literals inside infra/
 *   R5  every cloudflare_record resource sets lifecycle { prevent_destroy = true }
 *   R6  .gitignore keeps state / variable files out of git
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const CRED_NAME = /(token|secret|password|passwd|api_?key|private_?key|access_?key)/i;
const CRED_LITERALS = [
  [/\bsk_(live|test)_[A-Za-z0-9]{10,}/, "Stripe secret key"],
  [/\brk_(live|test)_[A-Za-z0-9]{10,}/, "Stripe restricted key"],
  [/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, "JWT"],
  [/\bsbp_[A-Fa-f0-9]{30,}/, "Supabase access token"],
  [/\b[A-Fa-f0-9]{37}\b/, "Cloudflare global key (37 hex)"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key id"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];
const FORBIDDEN_CMD = /\bterraform\s+(apply|destroy|import|state|taint|untaint|force-unlock)\b|-auto-approve\b|\btofu\s+(apply|destroy|import)\b/;

/** Strips # and // comments and /* *\/ blocks so rules look at code only. */
export function stripHclComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|\s)(#|\/\/).*$/, "$1")).join("\n");
}

/** Returns the body text of every `variable "<name>" { ... }` block (brace-balanced). */
export function variableBlocks(src) {
  const code = stripHclComments(src);
  const out = [];
  const re = /variable\s+"([^"]+)"\s*\{/g;
  let m;
  while ((m = re.exec(code))) {
    let depth = 1, i = re.lastIndex;
    while (i < code.length && depth > 0) { const c = code[i++]; if (c === "{") depth++; else if (c === "}") depth--; }
    out.push({ name: m[1], body: code.slice(re.lastIndex, i - 1) });
  }
  return out;
}

export function checkVariables(src, file = "variables.tf") {
  const problems = [];
  for (const v of variableBlocks(src)) {
    if (!CRED_NAME.test(v.name)) continue;
    if (!/^\s*sensitive\s*=\s*true\s*$/m.test(v.body)) problems.push(`${file}: variable "${v.name}" looks like a credential but is not sensitive = true`);
    const d = /^\s*default\s*=\s*(.+?)\s*$/m.exec(v.body);
    if (d && d[1] !== "null") problems.push(`${file}: variable "${v.name}" must not have a default (found ${d[1].slice(0, 20)}…)`);
  }
  return problems;
}

/** Brace-balanced resource blocks of a given type. */
export function resourceBlocks(src, type) {
  const code = stripHclComments(src);
  const out = [];
  const re = new RegExp(`resource\\s+"${type}"\\s+"([^"]+)"\\s*\\{`, "g");
  let m;
  while ((m = re.exec(code))) {
    let depth = 1, i = re.lastIndex;
    while (i < code.length && depth > 0) { const c = code[i++]; if (c === "{") depth++; else if (c === "}") depth--; }
    out.push({ name: m[1], body: code.slice(re.lastIndex, i - 1) });
  }
  return out;
}

export function checkDnsProtection(src, file = "main.tf") {
  return resourceBlocks(src, "cloudflare_record")
    .filter((r) => !/prevent_destroy\s*=\s*true/.test(r.body))
    .map((r) => `${file}: cloudflare_record.${r.name} is missing lifecycle { prevent_destroy = true }`);
}

export function checkWorkflow(src, file) {
  const problems = [];
  src.split("\n").forEach((line, i) => {
    if (line.trim().startsWith("#")) return;
    if (FORBIDDEN_CMD.test(line)) problems.push(`${file}:${i + 1}: forbidden Terraform command in CI (${line.trim().slice(0, 60)})`);
  });
  return problems;
}

export function checkLiterals(src, file) {
  const problems = [];
  for (const [re, label] of CRED_LITERALS) if (re.test(src)) problems.push(`${file}: contains what looks like a ${label}`);
  return problems;
}

export function checkGitignore(src) {
  const need = ["*.tfstate", ".terraform/", "terraform.tfvars"];
  return need.filter((n) => !src.includes(n)).map((n) => `.gitignore: missing "${n}"`);
}

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (e === ".terraform" || e === "node_modules") continue;
    statSync(p).isDirectory() ? out.push(...walk(p)) : out.push(p);
  }
  return out;
}

export function run(root = process.cwd()) {
  const problems = [];
  const infra = join(root, "infra");
  const files = walk(infra);
  for (const f of files) {
    const rel = relative(root, f);
    if (/\.(tfstate|tfplan)(\.|$)/.test(f) || /(^|\/)tfplan$/.test(f)) problems.push(`${rel}: state/plan files must not be in the repo`);
    if (/\.tfvars$/.test(f) && !/\.example$/.test(f)) problems.push(`${rel}: variable files must not be committed (use terraform.tfvars.example)`);
    if (!/\.(tf|tfvars|example|md|hcl)$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    problems.push(...checkLiterals(f.endsWith(".md") ? "" : text, rel));
    if (f.endsWith("variables.tf")) problems.push(...checkVariables(text, rel));
    if (f.endsWith("main.tf")) problems.push(...checkDnsProtection(text, rel));
  }
  const wfDir = join(root, ".github", "workflows");
  for (const f of walk(wfDir)) {
    const text = readFileSync(f, "utf8");
    if (/terraform|infra\/terraform|\btofu\b/.test(text)) problems.push(...checkWorkflow(text, relative(root, f)));
  }
  const gi = join(root, ".gitignore");
  problems.push(...(existsSync(gi) ? checkGitignore(readFileSync(gi, "utf8")) : [".gitignore: missing"]));
  if (!existsSync(join(infra, "terraform", "main.tf"))) problems.push("infra/terraform/main.tf: missing");
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = run();
  if (problems.length) {
    console.error(`✖ infra check failed (${problems.length}):\n` + problems.map((p) => `  - ${p}`).join("\n"));
    process.exit(1);
  }
  console.log("✔ infra check passed");
}
