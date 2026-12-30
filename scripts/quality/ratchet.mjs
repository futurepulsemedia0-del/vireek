#!/usr/bin/env node
// Ratchet: debt counters may only go down. Usage:
//   node scripts/ratchet.mjs [--audit quality-out/audit.json] [--baseline .quality/baseline.json] [--init|--update]
// QUALITY_MODE=report|warn|block  (default warn). block => exit 1 on any increase.
import fs from 'node:fs'; import path from 'node:path';
const a = process.argv.slice(2); const val = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const auditP = val('audit', 'quality-out/audit.json'), baseP = val('baseline', '.quality/baseline.json'); const mode = (process.env.QUALITY_MODE || 'warn').toLowerCase();
export const RATCHETED = ['text_px', 'hex_colors', 'fn_colors', 'raw_palette', 'arb_shadow', 'arb_radius', 'raw_tables', 'rtl_physical_tsx_total', 'rtl_physical_css', 'rtl_dir_icons', 'fmt_tolocale_noarg', 'fmt_currency_literal', 'fmt_date_manual', 'hardcoded_jsx_text', 'hardcoded_props', 'pages_without_t', 'locale_missing_keys', 'a11y_div_onclick', 'a11y_img_no_alt', 'a11y_input_no_label', 'a11y_icon_btn_no_name', 'a11y_small_target_cls', 'files_over_800_lines', 'select_star', 'n_plus_one_candidates', 'core_routes_without_test', 'routes_without_any_test', 'tables_without_rls_in_migrations', 'root_junk_files', 'edge_fn_unreferenced'];
const cur = JSON.parse(fs.readFileSync(auditP, 'utf8')).metrics; const now = {};
for (const id of RATCHETED) if (typeof cur[id]?.value === 'number' && cur[id].status !== 'NOT RUN') now[id] = cur[id].value;
if (a.includes('--init') || !fs.existsSync(baseP)) { fs.mkdirSync(path.dirname(baseP), { recursive: true }); fs.writeFileSync(baseP, JSON.stringify({ createdAt: new Date().toISOString(), values: now }, null, 2) + '\n'); console.log(`baseline created: ${baseP} (${Object.keys(now).length} counters)`); process.exit(0); }
const base = JSON.parse(fs.readFileSync(baseP, 'utf8')); const up = [], down = [], fresh = [];
for (const [id, v] of Object.entries(now)) { const b = base.values[id]; if (b === undefined) fresh.push(id); else if (v > b) up.push([id, b, v]); else if (v < b) down.push([id, b, v]); }
for (const [id, b, v] of up) console.log(`${mode === 'block' ? '::error' : '::warning'} ::RATCHET REGRESSION ${id}: ${b} -> ${v} (+${v - b})`);
for (const [id, b, v] of down) console.log(`improved ${id}: ${b} -> ${v}${a.includes('--update') ? ' (baseline lowered)' : ' (run with --update to lock in)'}`);
if (fresh.length) console.log(`new counters (not in baseline): ${fresh.join(', ')} — run --init after review`);
if (a.includes('--update')) { for (const [id, , v] of down) base.values[id] = v; for (const id of fresh) base.values[id] = now[id]; fs.writeFileSync(baseP, JSON.stringify(base, null, 2) + '\n'); } // never raises
console.log(`ratchet: regressions=${up.length} improvements=${down.length} mode=${mode}`);
process.exit(up.length && mode === 'block' ? 1 : 0);
