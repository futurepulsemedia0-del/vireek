#!/usr/bin/env node
// scripts/integrations/provider-register.mjs
//
// Keeps docs/integrations/providers/OWNER_REGISTER.md in step with the source tree.
//
//   node scripts/integrations/provider-register.mjs            report (= check): exit 1 if a provider used in code has no
//                                                              register row, or the generated block is out of date
//   node scripts/integrations/provider-register.mjs --write    merge-safe update of the register file
//   node scripts/integrations/provider-register.mjs --strict   also fail while any owner cell is still TODO(owner)
//   node scripts/integrations/provider-register.mjs --json     machine-readable report on stdout
//
// What the code CAN prove and this script fills in (names only, never values): environment-variable names read by
// edge functions, the functions that use each provider, inbound webhook/callback endpoints, Stripe event types the
// webhook functions reference, and outbound API hosts seen in fetch() calls.
// What the code CANNOT prove and this script leaves as TODO(owner): account owner, dashboard/account id,
// environments, granted scopes, events actually subscribed in the provider dashboard, last key rotation, DPA status.
//
// --write never overwrites a cell a human has filled in. It only (1) replaces empty cells with TODO(owner),
// (2) appends rows for providers newly found in code, and (3) regenerates the block between the BEGIN/END markers.
// Detection rules are the same as scripts/gen-provider-docs.mjs (shared list: scripts/lib/providerCatalog.mjs).
// Static regex scan: it can miss providers reached through computed URLs or non-edge code (api/, worker/, services/).

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROVIDERS } from '../lib/providerCatalog.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(HERE, '..', '..')
export const REGISTER_PATH = 'docs/integrations/providers/OWNER_REGISTER.md'
export const PROVIDER_DOCS_DIR = 'docs/integrations/providers'
export const TODO = 'TODO(owner)'
export const OWNER_COLUMNS = Object.freeze([
  'Provider',
  'Account owner (person/role)',
  'Dashboard / account id',
  'Environments (prod / sandbox)',
  'Scopes or permissions granted',
  'Webhook events subscribed',
  'Last key rotation',
  'DPA / contract status',
])
export const BEGIN_MARK = '<!-- BEGIN GENERATED: code-derived facts (npm run providers:register) — do not edit between the markers -->'
export const END_MARK = '<!-- END GENERATED -->'
/** Old rows that covered several catalog providers at once. Split only while all owner cells are still blank. */
export const LEGACY_ROW_ALIASES = Object.freeze({
  'Jobber / Housecall Pro / ServiceTitan': ['jobber', 'housecall-pro', 'servicetitan'],
})

const WEBHOOK_DIR = /webhook|callback|ingest|inbound/
const STRIPE_EVENT = /['"]((?:checkout|payment_intent|charge|invoice|customer|account|payout|refund|setup_intent|transfer|capital|balance)\.[a-z_]+(?:\.[a-z_]+)*)['"]/g
const IGNORED_HOST = /(^|\.)(localhost|example\.com|example\.org)$|\.(test|invalid|example|local)$/
const MAX_LISTED_FUNCTIONS = 30

const uniqSorted = (xs) => [...new Set(xs)].sort()
const code = (xs) => (xs.length ? xs.map((x) => `\`${x}\``).join(', ') : '—')

// ------------------------------------------------------------------------------------------------ scanning

/**
 * Pure scan. files: [{ dir: edge-function directory name, path: repo-relative path, text }].
 * Same rules as scripts/gen-provider-docs.mjs: a provider is "used" when a function matches by directory name, reads
 * a provider-prefixed env var, or calls a provider host; env vars read in _shared count even without a function.
 */
export function scanSources(files, catalog = PROVIDERS) {
  const providers = []
  for (const [name, slug, re, envRe, hostRe] of catalog) {
    const envMap = new Map()
    const fns = new Set()
    const hosts = new Set()
    const hooks = new Set()
    const events = new Set()
    for (const { dir, text } of files) {
      const envs = [...text.matchAll(/Deno\.env\.get\(\s*['"]([A-Z0-9_]+)['"]/g)].map((m) => m[1]).filter((e) => envRe.test(e))
      for (const e of envs) (envMap.get(e) ?? envMap.set(e, new Set()).get(e)).add(dir)
      if (dir.startsWith('_')) continue
      const hostHits = [...text.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase()).filter((h) => hostRe.test(h))
      hostHits.forEach((h) => hosts.add(h))
      if (re.test(dir) || envs.length || hostHits.length) {
        fns.add(dir)
        if (WEBHOOK_DIR.test(dir)) hooks.add(dir)
        if (slug === 'stripe' && /webhook/.test(dir)) for (const m of text.matchAll(STRIPE_EVENT)) events.add(m[1])
      }
    }
    if (!fns.size && !envMap.size) continue
    providers.push({
      name,
      slug,
      functions: uniqSorted(fns),
      envVars: uniqSorted(envMap.keys()),
      inboundEndpoints: uniqSorted(hooks),
      eventsHandled: uniqSorted(events),
      hosts: uniqSorted(hosts),
    })
  }
  return providers
}

/** Hosts called with a literal URL in fetch(...) that no catalog provider claims. Informational, never a failure. */
export function unclassifiedHosts(files, catalog = PROVIDERS) {
  const map = new Map()
  for (const { dir, text } of files) {
    for (const m of text.matchAll(/fetch\(\s*[`'"]https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const h = m[1].toLowerCase()
      if (IGNORED_HOST.test(h) || catalog.some((p) => p[4].test(h))) continue
      ;(map.get(h) ?? map.set(h, new Set()).get(h)).add(dir)
    }
  }
  return [...map].map(([host, set]) => ({ host, functions: uniqSorted(set) })).sort((a, b) => a.host.localeCompare(b.host))
}

const walk = (d) =>
  !existsSync(d) ? [] : readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? (n === 'node_modules' ? [] : walk(p)) : [p]
  })

export function loadFunctionFiles(root) {
  const base = join(root, 'supabase/functions')
  if (!existsSync(base)) throw new Error('supabase/functions not found — run from the repository root')
  const dirs = readdirSync(base).filter((n) => statSync(join(base, n)).isDirectory())
  return dirs.flatMap((dir) =>
    walk(join(base, dir))
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))
      .map((f) => ({ dir, path: f.slice(root.length + 1).replaceAll('\\', '/'), text: readFileSync(f, 'utf8') })),
  )
}

// ------------------------------------------------------------------------------------------------ register file

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim())
const isTableLine = (l) => /^\s*\|/.test(l)
const isSeparator = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l)

/**
 * Splits the file into: text before the owner table, the table rows, and the text after it (generated block removed).
 * Throws with a precise message on anything it cannot preserve safely.
 */
export function parseRegister(md) {
  const text = String(md).replace(/\r\n?/g, '\n')
  const begin = text.indexOf(BEGIN_MARK)
  const end = text.indexOf(END_MARK)
  if ((begin === -1) !== (end === -1) || (begin !== -1 && end < begin)) {
    throw new Error('generated-block markers are unbalanced; restore both BEGIN and END lines (or delete both) and rerun')
  }
  const hand = begin === -1 ? text : text.slice(0, begin) + text.slice(end + END_MARK.length).replace(/^\n/, '')
  const lines = hand.split('\n')
  const h = lines.findIndex(isTableLine)
  if (h === -1) return { before: hand.replace(/\n+$/, ''), rows: [], after: '', hasTable: false }
  if (JSON.stringify(splitRow(lines[h])) !== JSON.stringify(OWNER_COLUMNS)) {
    throw new Error(`owner table header changed; expected: | ${OWNER_COLUMNS.join(' | ')} |`)
  }
  if (!lines[h + 1] || !isSeparator(lines[h + 1])) throw new Error('owner table is missing its |---| separator row')
  const rows = []
  let i = h + 2
  for (; i < lines.length && isTableLine(lines[i]); i++) {
    const cells = splitRow(lines[i])
    if (cells.length !== OWNER_COLUMNS.length) {
      throw new Error(`row "${cells[0]}" has ${cells.length} cells, expected ${OWNER_COLUMNS.length}; fix it by hand (escape | inside cells as \\|)`)
    }
    rows.push({ name: cells[0], cells })
  }
  return { before: lines.slice(0, h).join('\n').replace(/\n+$/, ''), rows, after: lines.slice(i).join('\n').replace(/^\n+|\n+$/g, ''), hasTable: true }
}

const norm = (s) => String(s).trim().toLowerCase()
const isBlank = (c) => c === '' || c === TODO

/** slug -> register row name that covers it. */
export function coverage(rows, catalog = PROVIDERS) {
  const map = new Map()
  for (const r of rows) {
    const direct = catalog.find((p) => norm(p[0]) === norm(r.name) || p[1] === norm(r.name))
    const slugs = direct ? [direct[1]] : LEGACY_ROW_ALIASES[r.name] ?? []
    for (const s of slugs) if (!map.has(s)) map.set(s, r.name)
  }
  return map
}

export const missingProviders = (detected, rows, catalog = PROVIDERS) => {
  const covered = coverage(rows, catalog)
  return detected.filter((p) => !covered.has(p.slug))
}

/** Existing rows keep every filled cell; blanks become TODO(owner); new providers are appended in catalog order. */
export function mergeRows(rows, detected, catalog = PROVIDERS) {
  const out = []
  const rowFor = (name) => ({ name, cells: [name, ...OWNER_COLUMNS.slice(1).map(() => TODO)] })
  for (const r of rows) {
    const aliases = LEGACY_ROW_ALIASES[r.name]
    if (aliases && r.cells.slice(1).every(isBlank)) {
      // Blank combined legacy row: replace with one row per provider (nothing human-entered is lost).
      for (const slug of aliases) {
        const p = catalog.find((c) => c[1] === slug)
        if (p) out.push(rowFor(p[0]))
      }
      continue
    }
    out.push({ name: r.name, cells: r.cells.map((c, i) => (i > 0 && c === '' ? TODO : c)) })
  }
  const covered = coverage(out, catalog)
  for (const [name, slug] of catalog.map((p) => [p[0], p[1]])) {
    if (!covered.has(slug) && detected.some((d) => d.slug === slug)) out.push(rowFor(name))
  }
  return out
}

export const todoCount = (rows) => rows.reduce((n, r) => n + r.cells.slice(1).filter(isBlank).length, 0)

// ------------------------------------------------------------------------------------------------ rendering

export function renderGenerated(detected, unclassified, { docExists = () => false } = {}) {
  let md = `${BEGIN_MARK}\n\n## Facts the code can prove\n\n`
  md += 'Generated from `supabase/functions` by `npm run providers:register`; names only, **never secret values**. '
  md += 'Whether a key is actually set, who owns the account and which events are subscribed in the provider dashboard cannot be read from code: those stay in the table above as `TODO(owner)` until a person fills them.\n\n'
  md += `Providers detected in code: ${detected.length}. Per-provider setup pages: [README](README.md).\n`
  for (const p of detected) {
    const page = docExists(`${p.slug}.md`) ? ` — setup page: [${p.slug}.md](${p.slug}.md)` : ''
    md += `\n### ${p.name}${page}\n`
    md += `- Environment variables read (names only): ${code(p.envVars)}\n`
    const shown = p.functions.slice(0, MAX_LISTED_FUNCTIONS)
    md += `- Edge functions using it (${p.functions.length}): ${code(shown)}${p.functions.length > shown.length ? ` +${p.functions.length - shown.length} more` : ''}\n`
    md += `- Inbound endpoints (webhook / callback / ingest): ${code(p.inboundEndpoints)}\n`
    md += `- Event types referenced in webhook code${p.slug === 'stripe' ? '' : ' (only detected for Stripe)'}: ${p.slug === 'stripe' ? code(p.eventsHandled) : '—'}\n`
    md += `- Outbound API hosts seen in code: ${code(p.hosts)}\n`
  }
  md += '\n### Outbound hosts not matched to any known provider\n\n'
  md += unclassified.length
    ? `Literal \`fetch("https://…")\` targets in edge functions that no catalog provider claims. Review each: add real vendors to \`scripts/lib/providerCatalog.mjs\` and to the table above, or ignore public data sources.\n\n${unclassified.map((u) => `- \`${u.host}\` — ${code(u.functions.slice(0, 6))}${u.functions.length > 6 ? ` +${u.functions.length - 6} more` : ''}`).join('\n')}\n`
    : 'None found.\n'
  return `${md}\n${END_MARK}`
}

export function renderRegister(parsed, rows, generated) {
  const head = parsed.hasTable
    ? parsed.before
    : `${parsed.before ? `${parsed.before}\n\n` : '# Provider owner register (hand-maintained)\n\nFill the table and keep it current. **Never put secret values in this file.**\n\n'}`.replace(/\n+$/, '')
  const table = [
    `| ${OWNER_COLUMNS.join(' | ')} |`,
    `|${OWNER_COLUMNS.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.cells.join(' | ')} |`),
  ].join('\n')
  return `${head}\n\n${table}\n\n${parsed.after ? `${parsed.after}\n\n` : ''}${generated}\n`
}

// ------------------------------------------------------------------------------------------------ CLI

export function buildReport(root = REPO_ROOT) {
  const files = loadFunctionFiles(root)
  const detected = scanSources(files)
  const unclassified = unclassifiedHosts(files)
  const path = join(root, REGISTER_PATH)
  const current = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const parsed = parseRegister(current)
  const rows = mergeRows(parsed.rows, detected)
  const docExists = (n) => existsSync(join(root, PROVIDER_DOCS_DIR, n))
  const next = renderRegister(parsed, rows, renderGenerated(detected, unclassified, { docExists }))
  const detectedSlugs = new Set(detected.map((d) => d.slug))
  const rowsCoveringCode = new Set([...coverage(parsed.rows)].filter(([slug]) => detectedSlugs.has(slug)).map(([, name]) => name))
  return {
    detected,
    unclassified,
    missing: missingProviders(detected, parsed.rows),
    registerOnly: parsed.rows.filter((r) => !rowsCoveringCode.has(r.name)).map((r) => r.name),
    todoCells: todoCount(rows),
    stale: next !== current.replace(/\r\n?/g, '\n'),
    next,
    path,
  }
}

function main(argv) {
  const WRITE = argv.includes('--write')
  const STRICT = argv.includes('--strict')
  const JSON_OUT = argv.includes('--json')
  const unknown = argv.filter((a) => !['--write', '--strict', '--json'].includes(a))
  if (unknown.length) { console.error(`unknown option: ${unknown.join(' ')}`); return 1 }
  let r
  try { r = buildReport() } catch (e) { console.error(`error: ${e.message}`); return 1 }
  if (WRITE) {
    if (r.stale) writeFileSync(r.path, r.next)
    r = buildReport()
  }
  const failures = []
  if (r.missing.length) failures.push(`${r.missing.length} provider(s) used in code but missing from the register`)
  if (r.stale) failures.push('register is out of date — run: npm run providers:register')
  if (STRICT && r.todoCells) failures.push(`${r.todoCells} owner cell(s) still ${TODO}`)
  if (JSON_OUT) {
    const { next: _n, path: _p, ...pub } = r
    console.log(JSON.stringify({ ...pub, detected: r.detected.map((d) => d.slug), failures }, null, 2))
  } else {
    console.log(`providers detected in code: ${r.detected.length}`)
    if (r.missing.length) console.log(`MISSING from ${REGISTER_PATH}:\n${r.missing.map((p) => `  - ${p.name} (${p.functions.length} function(s), ${p.envVars.length} env var name(s))`).join('\n')}`)
    if (r.registerOnly.length) console.log(`in the register but not detected in code (informational): ${r.registerOnly.join(', ')}`)
    if (r.unclassified.length) console.log(`outbound hosts not matched to a provider (informational): ${r.unclassified.map((u) => u.host).join(', ')}`)
    console.log(`owner cells still ${TODO}: ${r.todoCells}`)
    console.log(failures.length ? `FAIL: ${failures.join('; ')}` : WRITE ? 'register written' : 'ok')
  }
  return failures.length ? 1 : 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)))
