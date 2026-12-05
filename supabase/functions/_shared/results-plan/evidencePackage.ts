// Results Plan — auditor evidence package: manifest assembly and offline verification. Pure; no I/O.
// The same checks are implemented standalone (no imports) in scripts/trust/verify-evidence-package.mjs so an auditor can run them
// without our code base. A test keeps the two in agreement.

import { canonicalJson, DEID_VERSION, sha256Hex, type DeidReport, type DeidRow } from "./deidentify.ts";

export const PACKAGE_VERSION = "evidence-package-v1";
export const MAX_PACKAGE_ROWS = 50_000;

export interface ChainAttestation { ok: boolean; checked: number; first_bad_seq: number | null; at: string }
export interface Manifest {
  package_version: typeof PACKAGE_VERSION;
  export_id: string;
  generated_at: string;
  deid_version: string;
  deid_params: { k_min: number; time_precision: "minute"; pseudonyms: string };
  method_document: string;
  row_count: number;
  first_seq: number | null;
  last_seq: number | null;
  first_prev_hash: string | null;
  head_hash: string | null;
  contiguous: boolean;
  rule_versions: string[];
  chain_attestation: ChainAttestation;
  rows_sha256: string;
  dropped_fields: Record<string, number>;
  suppressed_job_types: number;
  invalid_values: number;
  limits: string[];
  verification_steps: string[];
}
export interface EvidencePackage { manifest: Manifest; rows: DeidRow[] }

export const PACKAGE_LIMITS: readonly string[] = [
  "De-identified rows cannot be re-hashed: each ledger hash covers the original evidence. Only linkage (prev_hash to hash), order and gaps are checkable from this file.",
  "Full-chain recomputation on the original data is attested by Vireek (chain_attestation), not independently reproduced, unless the auditor is given supervised access.",
  "Vireek wrote the ledger and produced this package. No external anchor of the head hash exists.",
  "Pseudonyms are consistent inside this package only. Timestamps are minute precision. Free text, phone numbers and transcript fingerprints are not included.",
  "This package shows what was recorded, not that the underlying call, visit or payment happened.",
];
export const VERIFICATION_STEPS: readonly string[] = [
  "Recompute SHA-256 of the canonical JSON of `rows` and compare with rows_sha256.",
  "Check seq is consecutive from first_seq to last_seq (contiguous = true).",
  "Check every row's prev_hash equals the previous row's hash; for the first row it equals first_prev_hash.",
  "Check head_hash equals the last row's hash and row_count equals the number of rows.",
  "Run: node scripts/trust/verify-evidence-package.mjs <file>.json",
];

export function isContiguous(rows: readonly DeidRow[]): boolean {
  for (let i = 1; i < rows.length; i++) if (rows[i].seq !== rows[i - 1].seq + 1 || rows[i].prev_hash !== rows[i - 1].hash) return false;
  return true;
}

export async function buildPackage(args: {
  exportId: string; generatedAt: string; report: DeidReport; attestation: ChainAttestation; kMin: number; methodDocument: string;
}): Promise<EvidencePackage> {
  const { rows } = args.report;
  if (rows.length > MAX_PACKAGE_ROWS) throw new Error("PACKAGE_TOO_LARGE");
  const manifest: Manifest = {
    package_version: PACKAGE_VERSION,
    export_id: args.exportId,
    generated_at: args.generatedAt,
    deid_version: DEID_VERSION,
    deid_params: { k_min: args.kMin, time_precision: "minute", pseudonyms: "HMAC-SHA256, 96 bits, per-export key held by Vireek" },
    method_document: args.methodDocument,
    row_count: rows.length,
    first_seq: rows.length ? rows[0].seq : null,
    last_seq: rows.length ? rows[rows.length - 1].seq : null,
    first_prev_hash: rows.length ? rows[0].prev_hash : null,
    head_hash: rows.length ? rows[rows.length - 1].hash : null,
    contiguous: isContiguous(rows),
    rule_versions: [...new Set(rows.map((r) => r.rule_version))].sort(),
    chain_attestation: args.attestation,
    rows_sha256: await sha256Hex(canonicalJson(rows)),
    dropped_fields: args.report.droppedFields,
    suppressed_job_types: args.report.suppressedJobTypes,
    invalid_values: args.report.invalidValues,
    limits: [...PACKAGE_LIMITS],
    verification_steps: [...VERIFICATION_STEPS],
  };
  return { manifest, rows };
}

export interface VerifyResult { ok: boolean; problems: string[] }

export async function verifyPackage(p: EvidencePackage): Promise<VerifyResult> {
  const problems: string[] = [];
  const m = p?.manifest; const rows = p?.rows;
  if (!m || !Array.isArray(rows)) return { ok: false, problems: ["malformed package"] };
  if (m.package_version !== PACKAGE_VERSION) problems.push(`unknown package_version ${m.package_version}`);
  if (m.row_count !== rows.length) problems.push("row_count does not match rows");
  if (await sha256Hex(canonicalJson(rows)) !== m.rows_sha256) problems.push("rows_sha256 mismatch: rows were changed after export");
  if (rows.length) {
    if (rows[0].seq !== m.first_seq || rows[rows.length - 1].seq !== m.last_seq) problems.push("first_seq/last_seq mismatch");
    if (rows[0].prev_hash !== m.first_prev_hash) problems.push("first_prev_hash mismatch");
    if (rows[rows.length - 1].hash !== m.head_hash) problems.push("head_hash mismatch");
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].seq !== rows[i - 1].seq + 1) { problems.push(`gap before seq ${rows[i].seq}`); break; }
      if (rows[i].prev_hash !== rows[i - 1].hash) { problems.push(`broken link at seq ${rows[i].seq}`); break; }
    }
  } else if (m.first_seq !== null || m.head_hash !== null) problems.push("empty package with non-empty manifest");
  if (m.contiguous !== isContiguous(rows)) problems.push("contiguous flag inconsistent");
  if (!m.chain_attestation?.ok) problems.push("Vireek chain attestation is not ok");
  return { ok: problems.length === 0, problems };
}
