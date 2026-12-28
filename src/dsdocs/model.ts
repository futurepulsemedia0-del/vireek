/** Pure logic for the design-system docs: contrast, live checks, windowing. */
export interface ComponentRow { name: string; path: string; usedBy: number; test: boolean; story: boolean }
export interface Inventory {
  rules: { id: string; label: string }[];
  components: ComponentRow[];
  files: string[];
  /** [ruleIndex, fileIndex, line, matches] */
  hits: number[][];
  scanned: number;
}
export type Palette = Record<string, string>;

export const PAIRS: readonly (readonly [string, string, number])[] = [
  ['text-primary', 'bg-primary', 4.5], ['text-secondary', 'bg-primary', 4.5], ['text-muted', 'bg-primary', 4.5],
  ['accent-text', 'bg-primary', 4.5], ['cta-text', 'bg-primary', 4.5], ['on-accent', 'accent-fill', 4.5], ['on-cta', 'cta-fill', 4.5],
  ['success-text', 'bg-primary', 4.5], ['danger-text', 'bg-primary', 4.5], ['warning-text', 'bg-primary', 4.5], ['info-text', 'bg-primary', 4.5],
  ['danger-text', 'danger-subtle', 4.5], ['accent-text', 'accent-subtle', 4.5], ['cta-text', 'cta-subtle', 4.5],
  ['graphic-muted', 'bg-primary', 3], ['border-strong', 'bg-primary', 3],
];

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRows(palette: Palette) {
  return PAIRS.map(([fg, bg, min]) => {
    const a = luminance(palette[fg] ?? '');
    const b = luminance(palette[bg] ?? '');
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return { fg, bg, min, ratio, ok: ratio >= min }; // a missing token gives NaN, which fails
  });
}

export function ruleTotals(inv: Inventory): number[] {
  const totals = inv.rules.map(() => 0);
  for (const [r, , , n] of inv.hits) totals[r!] = (totals[r!] ?? 0) + n!;
  return totals;
}

export type CheckStatus = 'pass' | 'fail' | 'notRun' | 'notBuilt';
export interface Check { label: readonly [string, string]; status: CheckStatus; evidence: string }
export interface Facts { patterns: number; states: number; risks: number; anti: number; glossary: number; specs: number; sources: number; rollout: number; missingFa: number }

/** Evaluated in the browser from shipped data. Anything that needs tooling is reported as not run. */
export function liveChecks(inv: Inventory, light: Palette, dark: Palette, facts: Facts): Check[] {
  const out: Check[] = [];
  const add = (en: string, fa: string, status: CheckStatus, evidence = '—') => out.push({ label: [en, fa], status, evidence });
  const verdict = (ok: boolean): CheckStatus => (ok ? 'pass' : 'fail');
  const totals = ruleTotals(inv);
  const none = (en: string, fa: string, id: string) => {
    const n = totals[inv.rules.findIndex((r) => r.id === id)];
    add(en, fa, n === undefined ? 'notRun' : verdict(n === 0), String(n ?? '—'));
  };
  const coverage = (en: string, fa: string, key: 'test' | 'story') => {
    const have = inv.components.filter((c) => c[key]).length;
    add(en, fa, verdict(have === inv.components.length), `${have}/${inv.components.length}`);
  };
  const missing = Object.keys(light).filter((k) => !(k in dark));
  add('Every light token has a dark value', 'هر توکن روشن مقدار تیره دارد', verdict(!missing.length), missing.join(', ') || String(Object.keys(light).length));
  for (const [en, fa, p] of [['Contrast, light theme', 'کنتراست تم روشن', light], ['Contrast, dark theme', 'کنتراست تم تیره', dark]] as const) {
    const rows = contrastRows(p);
    const ok = rows.filter((r) => r.ok).length;
    add(en, fa, verdict(ok === rows.length), `${ok}/${rows.length}`);
  }
  none('No raw hex in classes', 'بدون hex خام در کلاس‌ها', 'hex-class');
  none('No transition-all', 'بدون transition-all', 'transition-all');
  none('Logical properties for RTL', 'ویژگی‌های منطقی برای RTL', 'physical');
  add('English and Persian copy are complete', 'متن انگلیسی و فارسی کامل است', verdict(!facts.missingFa), String(facts.missingFa));
  coverage('UI components with a test file', 'اجزای دارای تست', 'test');
  coverage('UI components with a Storybook story', 'اجزای دارای story', 'story');
  add('State and risk tables present', 'جدول وضعیت‌ها و ریسک‌ها', verdict(facts.states === 20 && facts.risks === 10), `${facts.states} / ${facts.risks}`);
  add('Anti-patterns, glossary and patterns', 'ضدالگو، واژه‌نامه و الگو', verdict(facts.anti === 24 && facts.glossary >= 40 && facts.patterns >= 18), `${facts.anti} / ${facts.glossary} / ${facts.patterns}`);
  add('Redline, file map and rollout', 'مشخصات، نقشه‌ی فایل و انتشار', verdict(facts.specs > 0 && facts.sources > 0 && facts.rollout > 0), `${facts.specs} / ${facts.sources} / ${facts.rollout}`);
  const [a, b] = windowRows(inv.hits.length, inv.hits.length * 20, 40, 384);
  add('Findings table draws only visible rows', 'جدول فقط ردیف‌های دیده‌شده را می‌کشد', verdict(b - a <= 40), `${b - a}/${inv.hits.length}`);
  for (const [en, fa] of [['Inventory freshness (ds:inventory:check)', 'تازگی فهرست'], ['Reduced motion (test:motion)', 'کاهش حرکت'], ['Keyboard walkthrough', 'پیمایش با صفحه‌کلید'], ['Touch targets (a11y:targets)', 'اهداف لمسی'], ['Screen reader pass', 'آزمون صفحه‌خوان'], ['axe and Lighthouse', 'axe و Lighthouse'], ['Cross-browser', 'مرورگرهای مختلف'], ['Table speed on a real device', 'سرعت جدول روی دستگاه واقعی']] as const) add(en, fa, 'notRun');
  add('Usage telemetry for these docs', 'سنجه‌ی استفاده از این مستندات', 'notBuilt');
  return out;
}

export function scoreSummary(checks: Check[]) {
  const count = (s: CheckStatus) => checks.filter((c) => c.status === s).length;
  const pass = count('pass');
  const evaluated = pass + count('fail');
  return { pass, evaluated, passPct: evaluated ? Math.round((100 * pass) / evaluated) : 0, unevaluatedPct: Math.round((100 * (checks.length - evaluated)) / (checks.length || 1)) };
}

export function windowRows(total: number, scrollTop: number, rowHeight: number, viewport: number, overscan = 4): [number, number] {
  const end = Math.min(total, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
  return [Math.max(0, Math.min(end, Math.floor(scrollTop / rowHeight) - overscan)), end];
}
