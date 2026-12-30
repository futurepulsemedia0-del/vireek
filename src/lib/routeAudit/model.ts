export interface RouteRow {
  path: string; component: string; redirect: boolean; area: string; lines: number;
  inNav: boolean; inSearch: boolean; refs: number; tested: boolean; i18n: boolean;
}
export type Verdict = 'redirect' | 'core' | 'keep' | 'hidden' | 'review';

export const VERDICT_LABEL: Record<Verdict, string> = {
  core: 'نامزد هسته', keep: 'نگه‌داشتن', hidden: 'خارج از منو', review: 'نیازمند بازبینی', redirect: 'Redirect',
};

export const CHAINS = [
  { name: 'تماس', match: /call|voicemail|contact|inbox|message/ },
  { name: 'Job', match: /job|schedul|dispatch|customer|calendar|appointment/ },
  { name: 'پول', match: /quote|estimate|invoice|payment|billing|money/ },
  { name: 'Sarah', match: /sarah|agent|script|handoff|voice/ },
  { name: 'تیم و تنظیمات', match: /team|role|setting|integration|staff/ },
] as const;

export const chainOf = (r: RouteRow) => CHAINS.find((c) => c.match.test(r.path))?.name ?? null;

/** Heuristic only; never proposes deletion, because usage is not measured. */
export function verdictOf(r: RouteRow): Verdict {
  if (r.redirect) return 'redirect';
  if (r.inNav) return r.tested && chainOf(r) ? 'core' : 'keep';
  return r.inSearch || r.refs > 0 ? 'hidden' : 'review';
}

export function toCsv(rows: RouteRow[]): string {
  const cols = ['path', 'component', 'area', 'lines', 'inNav', 'inSearch', 'refs', 'tested', 'i18n'] as const;
  const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  return [[...cols, 'verdict'].join(','), ...rows.map((r) => [...cols.map((c) => cell(r[c])), cell(verdictOf(r))].join(','))].join('\n');
}
