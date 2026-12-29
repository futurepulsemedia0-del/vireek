export const STATUSES = ['PASS', 'FAIL', 'NOTRUN', 'DEFERRED'] as const;
export const PRIORITIES = ['P0', 'P1', 'P2'] as const;
export const WEIGHTS = { trust: 25, action: 20, ux: 15, a11y: 15, data: 10, visual: 10, content: 5 } as const;
export type Domain = keyof typeof WEIGHTS;
export type Kind = 'score' | 'event' | 'metric' | 'ab' | 'adr' | 'premortem' | 'excluded' | 'file' | 'phase' | 'api' | 'test';
export type Data = Record<string, string>;
export interface Entry { id: string; kind: Kind; ref: string | null; data: Data }

/** Weighted PASS/(PASS+FAIL) per domain. NOT RUN and DEFERRED never count towards the score. */
export function scorecard(rows: Data[]) {
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  let num = 0;
  let den = 0;
  for (const [domain, weight] of Object.entries(WEIGHTS)) {
    const inDomain = rows.filter((r) => r.domain === domain);
    const pass = inDomain.filter((r) => r.status === 'PASS').length;
    const judged = pass + inDomain.filter((r) => r.status === 'FAIL').length;
    if (judged) { num += (weight * pass) / judged; den += weight; }
  }
  const pass = count('PASS');
  const fail = count('FAIL');
  const notRun = count('NOTRUN');
  const deferred = count('DEFERRED');
  return {
    pass, fail, notRun, deferred,
    score: den ? Math.round((num / den) * 100) : null,
    unevaluated: rows.length ? Math.round(((notRun + deferred) / rows.length) * 100) : 0,
  };
}

/** WCAG 2 contrast of two "r g b" token values; null when a token is missing. */
export function contrast(a: string, b: string): number | null {
  const lum = (v: string) => {
    const c = v.trim().split(/\s+/).map(Number);
    if (c.length !== 3 || c.some(Number.isNaN)) return null;
    const [r, g, bl] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const x = lum(a);
  const y = lum(b);
  return x === null || y === null ? null : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function toMarkdown(rows: Data[]) {
  const s = scorecard(rows);
  const lines = rows.map((r) => `- [${r.status === 'PASS' ? 'x' : ' '}] ${r.priority} ${r.domain}: ${r.title} — ${r.status}${r.evidence ? ` — ${r.evidence}` : ''}`);
  return `# Scorecard\n${lines.join('\n')}\n\nScore: ${s.score ?? '—'}/100. Unevaluated: ${s.unevaluated}%.`;
}
