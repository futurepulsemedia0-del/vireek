# Source-code claims gate (`claims:src`)

`npm run claims:src` closes a gap that `claims:check` and `claims:gate` (see [`claims-gate.md`](./claims-gate.md)) leave open: they scan **public pages and copy files**, so a "SOC 2", "HIPAA", "99.9%" or "penetration test" sentence that lives in any other `src/**/*.ts(x)` file (a dashboard panel, a shared component, a data module nobody lists) is never looked at. This gate reads **all** of `src/` (tests, stories, `.d.ts`, `src/test/`, `__fixtures__/`, `__tests__/` and `src/lib/trust/claims.ts` excluded).

**What it looks at.** Only visitor-facing text: string literals, template-literal text and JSX text. Identifiers, property names, lower-case enum values (`'hipaa'`), imports, URLs, Tailwind class lists and comments are never matched. Terms are defined in `scripts/claims-gate/src-terms.mjs`: SOC 1/2/3, ISO 27001-family and 9001, HITRUST / FedRAMP / StateRAMP / CSA STAR, `certified`, third-party/independently audited, HIPAA, PCI (DSS), `compliant`, `99.x%` and `100% uptime`, `uptime`, SLA-backed / guaranteed uptime, penetration/pen test, end-to-end encrypted / E2EE, bank/military/enterprise-grade, AES-256, "100% secure" / "unhackable" / "never breached".

**What makes an occurrence acceptable.** One of:

1. a **non-expired entry** in `docs/claims-register.json` whose `claim` or `match` phrase appears in the same text and contains the term (same matching, same evidence rules and same `expired` / `incomplete-evidence` codes as `claims:gate`), or a register exemption;
2. an explicit marker in the source, with a reason of 3+ words (12+ characters):
   ```tsx
   const copy = 'We do not hold a SOC 2 report yet'; // claim-ok: negative statement, reviewed by compliance owner
   // claim-ok: customer's own HIPAA duty, not a Vireek claim
   <p>HIPAA applies to your practice</p>
   {/* claim-ok: technician licence label, not a Vireek claim */}
   ```
   A trailing marker covers its own line; a marker alone on a line covers itself and the line below. Markers inside strings do not count. A marker with a bare id or a one-word reason is reported and covers nothing. The older `// claim-ok: <claim id>` used by `claims:check` keeps working there; append a reason after the id to satisfy both.

**The ratchet.** `scripts/claims-gate/src-claims.baseline.json` records, per file and per term, how many unresolved occurrences existed when the gate was introduced. The number may only go down. A new occurrence, a new file, or a term that changes id in a file counts as growth. Line numbers are not stored, so unrelated edits do not disturb it.

**Modes** (field `"mode"` in the baseline file; `--mode warn|enforce` overrides):

| Mode | Growth / invalid marker / register error | Baseline slack (fewer unresolved than the baseline says) |
|---|---|---|
| `warn` (current) | printed, GitHub `::warning` annotations, **exit 0** | printed |
| `enforce` | **exit 1** | **exit 1**: run `npm run claims:src:baseline` to lock the improvement in |

A broken `docs/claims-register.json`, a missing or malformed baseline exits **2** in either mode (the tool itself is unusable).

```
npm run claims:src                 # CI check
npm run claims:src:baseline        # rewrite the baseline; refuses to raise any count
node scripts/claims-gate/check-src-claims.mjs --write-baseline --allow-increase   # reviewed exception only (e.g. a file rename)
node scripts/claims-gate/check-src-claims.mjs --list                              # every unresolved occurrence, file:line
node scripts/claims-gate/check-src-claims.mjs --now 2027-01-01                     # preview what expires by a date
npm run test:scripts:claims-src    # unit + CLI tests with fixtures (scripts/claims-gate/fixtures/src-claims/)
```

**Rollout note.** On the inspected snapshot the register is empty, so all 267 occurrences in 79 files are unresolved and grandfathered by the baseline. A large share are not Vireek claims at all (technician or refrigerant "certified" fields, penetration-test tracking screens under `src/pages/admin`, product features that mention HIPAA or PCI for customers). Those need a `claim-ok` reason, not a register entry. **[VERIFY]** the count against your current local copy and rerun `npm run claims:src:baseline` once before merging. Flip `"mode"` to `"enforce"` in the baseline file only after the list has been triaged. **[COUNSEL]** decides which wording needs evidence; the gate only proves it is on file and in date.

**What this does not catch:** text built at runtime or fetched from the database, i18n namespaces under `src/locales/`, claims written with different wording ("never goes down"), identifiers shown to users through a lookup table, and anything outside `src/` (edge functions, `content/blog`, `public/`: covered by the other gates).
