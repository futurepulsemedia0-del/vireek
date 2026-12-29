/** Pure scorecard math over the real Getting Started checklist. */
import { GROUPS, type StepView } from '@/lib/gettingStarted';

export type Verdict = 'PASS' | 'FAIL' | 'SKIPPED' | 'NOT CHECKED';
export const VERDICT: Record<StepView['status'], Verdict> = { done: 'PASS', todo: 'FAIL', skipped: 'SKIPPED', unknown: 'NOT CHECKED' };

export function tally(steps: readonly StepView[]) {
  const n = (s: StepView['status']) => steps.filter((x) => x.status === s).length;
  const pass = n('done');
  const fail = n('todo');
  const open = steps.length - pass - fail;
  return {
    pass, fail, open, total: steps.length,
    /** null when nothing can be judged, so we never show a made-up 0 or 100. */
    score: pass + fail ? Math.round((pass / (pass + fail)) * 100) : null,
    openPct: steps.length ? Math.round((open / steps.length) * 100) : 0,
  };
}

export const byArea = (steps: readonly StepView[]) =>
  GROUPS.map((g) => ({ title: g.title, ...tally(steps.filter((s) => s.group === g.key)) })).filter((a) => a.total > 0);

export const toMarkdown = (steps: readonly StepView[]) =>
  steps.map((s) => `- [${s.status === 'done' ? 'x' : ' '}] ${s.title}: ${VERDICT[s.status]}`).join('\n');
