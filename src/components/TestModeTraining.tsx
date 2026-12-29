/** Guided practice: each step is ticked from the account's real workflows and runs. */
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';
import type { CompiledRun, CompiledWorkflow } from '@/lib/workflowCompiler';

export function TestModeTraining({ flows, runs }: { flows: CompiledWorkflow[]; runs: CompiledRun[] }) {
  const tests = runs.filter((r) => r.mode === 'test');
  const steps = [
    { label: 'Compile a workflow from plain instructions', done: flows.length > 0 },
    { label: 'Start a test run', done: tests.length > 0 },
    { label: 'Finish a test run and review its simulated output', done: tests.some((r) => r.status === 'completed') },
    { label: 'Promote a tested workflow to live', done: flows.some((f) => f.status === 'live') },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-4" aria-labelledby="test-training">
      <h2 id="test-training" className="font-semibold text-text-primary">Practice safely ({done} of {steps.length})</h2>
      <ol className="mt-2 space-y-2">
        {steps.map((s) => {
          const Icon = s.done ? CheckCircle2 : Circle;
          return (
            <li key={s.label} className="flex items-center gap-2 text-sm text-text-primary">
              <Icon size={16} aria-hidden="true" className={s.done ? 'text-success' : 'text-text-secondary'} />
              <span>{s.label}<span className="sr-only">{s.done ? ' (done)' : ' (not done)'}</span></span>
            </li>
          );
        })}
      </ol>
      <Link to="/dashboard/workflow-compiler" className="mt-3 inline-block text-sm text-text-secondary underline">Open Workflow Compiler</Link>
    </section>
  );
}
