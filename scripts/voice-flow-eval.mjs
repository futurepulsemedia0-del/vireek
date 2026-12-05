#!/usr/bin/env node
// scripts/voice-flow-eval.mjs  (Node >= 22.18)
//
//   node scripts/voice-flow-eval.mjs                     full scorecard (deterministic, no network, no LLM): the CI gate
//   node scripts/voice-flow-eval.mjs --skip-vertical     booking + idempotency only
//   node scripts/voice-flow-eval.mjs --update-manifest   re-hash datasets (after a deliberate dataset edit + version bump)
//   node scripts/voice-flow-eval.mjs --update-baseline   store current metrics as the new baseline (review the diff!)
//
// Voice-flow golden sets, versioned in eval/voice-flows/manifest.json (sha256 + version + case count):
//   booking              capacityEngine.evaluateSlot  - never offer a slot the shop cannot serve
//   booking-idempotency  findDuplicateBooking         - a retried tool call must not create a second job
// plus the existing Vertical AI eval (scripts/vertical-eval.mjs: emergency detection, intent/trade, price accuracy,
// grounding, cross-tenant leakage), run as a child process and merged into one scorecard.
// NOT covered (needs live LLM / real audio, see docs/security/voice-redteam-playbook.md): model tool-call choice, ASR errors.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runBookingCase, runDuplicateCase, scoreBooking, scoreDuplicates, evaluateGates, compareBaseline, verifyManifest, sha256Of, GATES } from "../eval/voice-flows/lib.mjs";

const root = new URL("../eval/voice-flows/", import.meta.url);
const args = process.argv.slice(2);
const manifestUrl = new URL("manifest.json", root);
const baselineUrl = new URL("baseline.json", root);
const outDir = new URL("out/", root);

const readText = (u) => readFileSync(u, "utf8");
const datasetFiles = ["datasets/booking.v1.json", "datasets/booking-idempotency.v1.json"];
const files = new Map(datasetFiles.map((f) => [f, readText(new URL(f, root))]));

if (args.includes("--update-manifest")) {
  const datasets = datasetFiles.map((f) => { const p = JSON.parse(files.get(f)); return { id: p.dataset, file: f, version: p.version, sha256: sha256Of(files.get(f)), cases: p.cases.length }; });
  writeFileSync(manifestUrl, JSON.stringify({ schema: 1, datasets }, null, 2) + "\n");
  console.log("manifest updated:", datasets.map((d) => `${d.id}@${d.version} (${d.cases} cases)`).join(", "));
  process.exit(0);
}

if (!existsSync(manifestUrl)) { console.error("manifest.json missing - run with --update-manifest once"); process.exit(1); }
const manifest = JSON.parse(readText(manifestUrl));
const problems = verifyManifest(manifest, files);

const data = (f) => JSON.parse(files.get(f)).cases;
const bookingRows = data(datasetFiles[0]).map(runBookingCase);
const dupRows = data(datasetFiles[1]).map(runDuplicateCase);
const metrics = { ...scoreBooking(bookingRows), ...scoreDuplicates(dupRows) };

let verticalExit = null;
if (!args.includes("--skip-vertical")) {
  const script = fileURLToPath(new URL("vertical-eval.mjs", import.meta.url));
  const r = spawnSync(process.execPath, ["--no-warnings", script], { encoding: "utf8" });
  verticalExit = r.status;
  const reportPath = fileURLToPath(new URL("../eval/vertical-ai/report.json", import.meta.url));
  if (existsSync(reportPath)) Object.assign(metrics, JSON.parse(readFileSync(reportPath, "utf8")).metrics, { verticalCases: JSON.parse(readFileSync(reportPath, "utf8")).metrics.cases });
  delete metrics.cases; delete metrics.emergencyCases;
  if (verticalExit !== 0) problems.push(`vertical-eval exited ${verticalExit} (its own gates/baseline; run: node scripts/vertical-eval.mjs)`);
}

const baseline = existsSync(baselineUrl) ? JSON.parse(readText(baselineUrl)) : {};
const gateFails = evaluateGates(metrics, GATES);
const regress = compareBaseline(metrics, baseline);
const failedRows = [...bookingRows.filter((r) => !r.offeredOk || r.reasonOk === false || r.techOk === false), ...dupRows.filter((r) => !r.ok)];

mkdirSync(outDir, { recursive: true });
const report = { datasets: manifest.datasets.map(({ id, version, cases }) => ({ id, version, cases })), metrics, gateFails, regress, problems, failures: failedRows };
writeFileSync(new URL("report.json", outDir), JSON.stringify(report, null, 2) + "\n");
const md = ["# Voice-flow eval scorecard", "", "| metric | value |", "|---|---|", ...Object.entries(metrics).map(([k, v]) => `| ${k} | ${v == null ? "n/a" : typeof v === "number" && !Number.isInteger(v) ? v.toFixed(4) : v} |`), "", gateFails.length ? `**GATE FAIL:** ${gateFails.join("; ")}` : "Gates: PASS", regress.length ? `**REGRESSION:** ${regress.join("; ")}` : "Regression vs baseline: none", problems.length ? `**PROBLEMS:** ${problems.join("; ")}` : ""].join("\n");
writeFileSync(new URL("scorecard.md", outDir), md + "\n");

if (args.includes("--update-baseline")) writeFileSync(baselineUrl, JSON.stringify(metrics, null, 2) + "\n");

console.log(md);
for (const f of failedRows) console.log(" -", JSON.stringify(f));
process.exit(gateFails.length || regress.length || problems.length ? 1 : 0);
