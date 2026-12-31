/** Pure helpers for the Sarah Studio spec page. Every value is derived from repository sources; nothing is sample data. */
import { EVENT_REGISTRY, GA_NAME_RE } from '@/lib/analyticsEvents';
import { BRAND_COLORS } from '@/styles/tokens.generated';
import tailwindSource from '../../../tailwind.config.js?raw';
import bundleSource from '../../../scripts/check-bundle-size.mjs?raw';
import lighthouse from '../../../lighthouserc.json';

export type Theme = 'light' | 'dark';

/* ---------- colour ---------- */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const SURFACES = ['bg-primary', 'bg-secondary'] as const;
const PAIRS: ReadonlyArray<readonly [string, string]> = [
  ...['text-primary', 'text-secondary', 'text-muted'].flatMap((fg) => SURFACES.map((bg) => [fg, bg] as const)),
  ...['accent', 'cta', 'success', 'danger', 'warning', 'info'].map((n) => [`${n}-text`, `${n}-subtle`] as const),
  ['on-accent', 'accent-fill'],
  ['on-cta', 'cta-fill'],
];

export interface ContrastRow { theme: Theme; fg: string; bg: string; ratio: number; pass: boolean }

export function contrastReport(): ContrastRow[] {
  return (['light', 'dark'] as const).flatMap((theme) => {
    const palette = BRAND_COLORS[theme] as Record<string, string>;
    return PAIRS.map(([fg, bg]) => {
      const ratio = contrastRatio(palette[fg]!, palette[bg]!);
      return { theme, fg, bg, ratio, pass: ratio >= 4.5 };
    });
  });
}

export const SWATCHES = [
  'bg-primary', 'bg-secondary', 'bg-tertiary', 'text-primary', 'text-secondary', 'text-muted', 'border-default', 'border-strong',
  'accent-fill', 'cta-fill', 'success-graphic', 'danger-graphic', 'warning-graphic', 'info-graphic',
] as const;

/* ---------- motion and budgets, parsed from their single sources ---------- */
export function parseDurations(source: string): Array<{ name: string; ms: number }> {
  const block = /transitionDuration:\s*\{([^}]*)\}/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/(\w+):\s*'(\d+)ms'/g)].map((m) => ({ name: m[1]!, ms: Number(m[2]) }));
}
export const DURATIONS = parseDurations(tailwindSource);

export function parseBundleBudgets(source: string): Array<{ name: string; target: string }> {
  return [...source.matchAll(/num\('BUDGET_(\w+?)_KB',\s*(\d+)\)/g)].map((m) => ({ name: m[1]!, target: `≤ ${m[2]} KB (gzip)` }));
}
export const BUNDLE_BUDGETS = parseBundleBudgets(bundleSource);

type Assertion = [string, { maxNumericValue?: number; minScore?: number }];
export const LIGHTHOUSE_BUDGETS = Object.entries(lighthouse.ci.assert.assertions as unknown as Record<string, string | Assertion>)
  .flatMap(([name, rule]) => {
    if (!Array.isArray(rule)) return [];
    const { maxNumericValue, minScore } = rule[1];
    return [{ name, target: maxNumericValue !== undefined ? `≤ ${maxNumericValue}` : `≥ ${minScore}` }];
  });

/* ---------- analytics ---------- */
export const EVENTS = Object.entries(EVENT_REGISTRY).map(([name, def]) => ({
  name,
  owner: def.owner as string,
  description: def.description as string,
  pii: def.pii as boolean,
  properties: Object.keys(def.properties),
}));

/* ---------- decision records ---------- */
export interface Adr { file: string; title: string; status: string; body: string }

export function parseAdr(file: string, markdown: string): Adr {
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? file;
  // Three formats exist in docs/adr: "- **Status:** x", "## Status" and YAML front matter "status: x".
  const status = /\*\*Status:\*\*\s*(.+)$|^##\s*Status\s*\n+(.+)$|^status:\s*(.+)$/m.exec(markdown);
  return { file, title, status: (status?.[1] ?? status?.[2] ?? status?.[3] ?? '').trim(), body: markdown.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#\s+.+\n/m, '').trim() };
}

const adrFiles = import.meta.glob('../../../docs/adr/[0-9]*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const ADRS: Adr[] = Object.entries(adrFiles)
  .map(([path, md]) => parseAdr(path.split('/').pop()!, md))
  .sort((a, b) => a.file.localeCompare(b.file));

/* ---------- content ---------- */
export function flattenStrings(node: unknown, prefix = ''): Array<[string, string]> {
  if (typeof node === 'string') return [[prefix, node]];
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([k, v]) => flattenStrings(v, prefix ? `${prefix}.${k}` : k));
}

/** Flesch-Kincaid grade level (English only). */
export function readingGrade(sentences: string[]): number {
  const words = sentences.join(' ').split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (!words.length) return 0;
  const syllables = words.reduce((sum, w) => sum + Math.max(1, (w.toLowerCase().replace(/[^a-z]/g, '').replace(/e$/, '').match(/[aeiouy]+/g) ?? []).length), 0);
  const count = sentences.reduce((sum, s) => sum + Math.max(1, (s.match(/[.!?](\s|$)/g) ?? []).length), 0);
  return 0.39 * (words.length / count) + 11.8 * (syllables / words.length) - 15.59;
}

/* ---------- AI trust ---------- */
export function wilson(successes: number, trials: number): [number, number] | null {
  if (!Number.isInteger(successes) || !Number.isInteger(trials) || trials <= 0 || successes < 0 || successes > trials) return null;
  const z = 1.96;
  const p = successes / trials;
  const d = 1 + (z * z) / trials;
  const centre = p + (z * z) / (2 * trials);
  const margin = z * Math.sqrt((p * (1 - p)) / trials + (z * z) / (4 * trials * trials));
  return [Math.max(0, (centre - margin) / d), Math.min(1, (centre + margin) / d)];
}

/** Keeps the last three digits. Short inputs are masked completely. */
export function maskPhone(value: string): string {
  const total = (value.match(/\d/g) ?? []).length;
  let seen = 0;
  return value.replace(/\d/g, (digit) => (++seen > total - 3 && total >= 7 ? digit : '•'));
}

/* ---------- live checks ---------- */
export interface CheckResult { id: 'contrast' | 'names' | 'pii' | 'adr' | 'i18n' | 'text'; pass: boolean; evidence: string }

export function runChecks(input: { enKeys: string[]; faKeys: string[]; smallText: number }): CheckResult[] {
  const contrast = contrastReport();
  const failed = contrast.filter((r) => !r.pass);
  const badNames = EVENTS.filter((e) => !GA_NAME_RE.test(e.name));
  const withStatus = ADRS.filter((a) => a.status).length;
  const missing = [...input.enKeys.filter((k) => !input.faKeys.includes(k)), ...input.faKeys.filter((k) => !input.enKeys.includes(k))];
  return [
    { id: 'contrast', pass: failed.length === 0, evidence: failed.length ? failed.map((r) => `${r.theme} ${r.fg}/${r.bg} ${r.ratio.toFixed(2)}`).join(', ') : `${contrast.length}/${contrast.length}` },
    { id: 'names', pass: badNames.length === 0, evidence: badNames.length ? badNames.map((e) => e.name).join(', ') : `${EVENTS.length}/${EVENTS.length}` },
    { id: 'pii', pass: EVENTS.every((e) => !e.pii), evidence: `${EVENTS.filter((e) => !e.pii).length}/${EVENTS.length}` },
    { id: 'adr', pass: ADRS.length > 0 && withStatus === ADRS.length, evidence: `${withStatus}/${ADRS.length}` },
    { id: 'i18n', pass: missing.length === 0, evidence: missing.join(', ') || `${input.enKeys.length}/${input.faKeys.length}` },
    { id: 'text', pass: input.smallText === 0, evidence: String(input.smallText) },
  ];
}
