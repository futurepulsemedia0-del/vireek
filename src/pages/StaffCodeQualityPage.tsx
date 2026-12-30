import { useState } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatDate, formatNumber } from '@/lib/format';
import data from '@/data/codeQualitySnapshot.json';

type Metric = { value: number; estimated: boolean; files: (string | number)[][] };
const metrics = data.metrics as Record<string, Metric>;

const AREAS: Record<string, [string, string][]> = {
  'Design tokens': [['text_px', 'Pixel font sizes'], ['hex_colors', 'Hex colors'], ['fn_colors', 'rgb/hsl colors'], ['raw_palette', 'Raw palette classes'], ['arb_shadow', 'Custom shadows'], ['arb_radius', 'Custom radii'], ['arb_px', 'Custom pixel sizes'], ['inline_style', 'Inline styles'], ['raw_tables', 'Raw tables']],
  'RTL and translation': [['rtl_physical_tsx_total', 'Left/right classes'], ['rtl_physical_css', 'Left/right CSS'], ['rtl_dir_icons', 'Directional icons'], ['pages_without_t', 'Pages without translation'], ['hardcoded_jsx_text', 'Hardcoded text'], ['hardcoded_props', 'Hardcoded attributes'], ['locale_missing_keys', 'Missing translation keys'], ['locale_orphan_keys', 'Unused translation keys'], ['fmt_date_manual', 'Manual date formatting']],
  Accessibility: [['a11y_div_onclick', 'Clickable div or span'], ['a11y_img_no_alt', 'Images without alt'], ['a11y_input_no_label', 'Inputs without label'], ['a11y_icon_btn_no_name', 'Unnamed icon buttons'], ['a11y_small_target_cls', 'Small touch targets'], ['a11y_outline_none', 'Removed focus outlines']],
  Performance: [['files_over_800_lines', 'Files over 800 lines'], ['select_star', 'Select-all queries'], ['n_plus_one_candidates', 'Possible N+1 queries'], ['fk_cols_without_index', 'Foreign keys without index']],
  'Tests and security': [['core_routes_without_test', 'Core routes without tests'], ['routes_without_any_test', 'Routes without tests'], ['tables_without_rls_in_migrations', 'Tables without RLS in migrations'], ['edge_fn_unreferenced', 'Edge functions with no caller'], ['root_junk_files', 'Stray files in repo root']],
};

// [gate, metrics that measure it]. An empty list means this snapshot does not measure the gate.
const GATES: [string, string[]][] = [
  ['G1 Design token debt', ['text_px', 'hex_colors', 'raw_palette', 'arb_shadow', 'arb_radius']], ['G2 Right-to-left layout', ['rtl_physical_tsx_total', 'rtl_physical_css']],
  ['G3 Directional icons', ['rtl_dir_icons']], ['G4 Translation key parity', ['locale_missing_keys']], ['G5 Hardcoded text', ['hardcoded_jsx_text', 'hardcoded_props', 'pages_without_t']],
  ['G6 Manual formatting', ['fmt_tolocale_noarg', 'fmt_currency_literal', 'fmt_date_manual']], ['G7 Static accessibility', ['a11y_div_onclick', 'a11y_img_no_alt', 'a11y_input_no_label', 'a11y_icon_btn_no_name']],
  ['G8 Runtime accessibility (axe)', []], ['G9 Target size', []], ['G10 Bundle budget', []], ['G11 Lighthouse', []], ['G12 Core route tests', ['core_routes_without_test']],
  ['G13 Row level security', ['tables_without_rls_in_migrations']], ['G14 Repository hygiene', ['root_junk_files']], ['G15 Pseudo-locale', []], ['G16 Feature flag ownership', []],
  ['G17 Unused edge functions', ['edge_fn_unreferenced']], ['G18 Risky queries', ['select_star', 'n_plus_one_candidates', 'fk_cols_without_index']],
];

const listed = new Set(Object.values(AREAS).flat().map(([id]) => id));
const others = Object.entries(metrics).filter(([id]) => !listed.has(id));

const num = (n: number) => formatNumber(n);

function gateState(ids: string[]) {
  if (!ids.length || ids.some((id) => !metrics[id])) return { label: 'Not checked', tone: 'text-text-secondary' };
  const open = ids.reduce((sum, id) => sum + metrics[id].value, 0);
  return open ? { label: `${num(open)} open`, tone: 'text-text-primary font-semibold' } : { label: 'Clear', tone: 'text-success' };
}

export function StaffCodeQualityPage() {
  const [area, setArea] = useState(Object.keys(AREAS)[0]);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <PageHeader title="Code quality" context={`Static scan from ${formatDate(data.generatedAt)}. Counts marked “estimate” come from heuristics and need review.`} />

      <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="group" aria-label="Area">
        {Object.keys(AREAS).map((name) => (
          <button key={name} type="button" aria-pressed={area === name} onClick={() => setArea(name)}
            className={`min-h-9 rounded-control px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${area === name ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary'}`}>
            {name}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-border">
        {AREAS[area].map(([id, label]) => {
          const m = metrics[id];
          return (
            <li key={id}>
              <details>
                <summary className="flex cursor-pointer items-baseline justify-between gap-4 py-3 text-sm">
                  <span className="text-text-primary">{label}{m?.estimated && <span className="ms-2 text-xs text-text-secondary">estimate</span>}</span>
                  <span className="text-lg font-semibold tabular-nums text-text-primary">{m ? num(m.value) : 'Not checked'}</span>
                </summary>
                <ul className="mb-3 rounded-inset bg-bg-secondary p-3 text-xs text-text-secondary">
                  {m?.files.length ? m.files.map(([file, count]) => (
                    <li key={file} className="flex justify-between gap-4 py-1"><span className="break-all" dir="ltr">{file}</span><span className="tabular-nums">{count}</span></li>
                  )) : <li>No file list for this count.</li>}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>

      <h2 className="mb-2 mt-10 text-lg font-semibold text-text-primary">What to fix first</h2>
      <ol className="divide-y divide-border">
        {data.findings.map((f) => (
          <li key={f.title} className="flex gap-4 py-3 text-sm">
            <span className="w-8 shrink-0 font-semibold text-text-primary">{f.p}</span>
            <div><p className="text-text-primary">{f.title}</p><p className="text-xs text-text-secondary">{f.fix}</p></div>
          </li>
        ))}
      </ol>

      <h2 className="mb-2 mt-10 text-lg font-semibold text-text-primary">Quality gates</h2>
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {GATES.map(([name, ids]) => {
          const state = gateState(ids);
          return <li key={name} className="flex justify-between gap-4 border-b border-border py-2 text-sm"><span className="text-text-primary">{name}</span><span className={state.tone}>{state.label}</span></li>;
        })}
      </ul>

      <details className="mt-10">
        <summary className="cursor-pointer text-lg font-semibold text-text-primary">All other counts</summary>
        <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
          {others.map(([id, m]) => (
            <div key={id} className="flex justify-between gap-4 border-b border-border py-2 text-sm">
              <dt className="text-text-secondary">{id.replace(/_/g, ' ')}</dt>
              <dd className="tabular-nums text-text-primary">{num(m.value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </main>
  );
}
