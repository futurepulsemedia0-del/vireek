/** Path chooser plus a one-step-at-a-time guide over the real checklist. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import type { StepView } from '@/lib/gettingStarted';
import { track } from '@/lib/activationUi';

type Path = 'guided' | 'call';
const KEY = 'vireek.activation.path';
const read = (): Path => { try { return localStorage.getItem(KEY) === 'call' ? 'call' : 'guided'; } catch { return 'guided'; } };

export function ActivationWizard({ steps, ownerId, isOwner }: { steps: readonly StepView[]; ownerId?: string; isOwner: boolean }) {
  const navigate = useNavigate();
  const [path, setPath] = useState<Path>(read);
  const [picked, setPicked] = useState<string | null>(null);
  const open = steps.filter((s) => s.status === 'todo' || s.status === 'unknown');
  // "Hear it first" moves the first call to the front without dropping any step.
  const queue = path === 'call' ? [...open].sort((a, b) => Number(b.key === 'first_call') - Number(a.key === 'first_call')) : open;
  const index = Math.max(0, queue.findIndex((s) => s.key === picked));
  const step = queue[index];

  const choose = (p: Path) => {
    setPath(p); setPicked(null);
    try { localStorage.setItem(KEY, p); } catch { /* preference only */ }
    void track(ownerId, 'act_path_selected', p);
  };

  return (
    <section aria-label="Setup guide" className="rounded-2xl border border-border bg-bg-secondary p-4 shadow-card dark:shadow-card-dark">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={path === 'guided' ? 'primary' : 'secondary'} aria-pressed={path === 'guided'} onClick={() => choose('guided')}>Set up step by step</Button>
        {isOwner && <Button size="sm" variant={path === 'call' ? 'primary' : 'secondary'} aria-pressed={path === 'call'} onClick={() => choose('call')}>Hear a call first</Button>}
        <Button size="sm" variant="ghost" onClick={() => { void track(ownerId, 'act_demo_opened', 'demo'); navigate('/demo'); }}>See the demo</Button>
      </div>
      {step ? (
        <div className="mt-4" aria-live="polite">
          <p className="text-xs text-text-secondary">Step {index + 1} of {queue.length} remaining</p>
          <h2 className="text-base font-semibold text-text-primary">{step.title}</h2>
          <p className="text-sm text-text-secondary">{step.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { void track(ownerId, 'act_step_cta_clicked', step.key); navigate(step.href); }}>{step.cta}</Button>
            <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => setPicked(queue[index - 1].key)}>Back</Button>
            <Button size="sm" variant="ghost" disabled={index === queue.length - 1} onClick={() => setPicked(queue[index + 1].key)}>Next</Button>
          </div>
        </div>
      ) : <p className="mt-4 text-sm text-text-secondary">No steps are waiting for you.</p>}
    </section>
  );
}
