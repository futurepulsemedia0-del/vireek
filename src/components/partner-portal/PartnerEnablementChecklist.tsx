import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { SELF_ITEM_IDS, computeEnablementProgress, toStoredId } from '@/lib/partnerEnablement';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Enablement checklist. Reuses the Academy tables (no new table, no new LMS):
 * lessons + certificate are derived; the self-reported items are rows in partner_academy_progress
 * with an "enablement:" lesson_id. See src/lib/partnerEnablement.ts and docs/partners/enablement.md.
 */
export function PartnerEnablementChecklist() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [stored, setStored] = useState<Set<string>>(new Set());
  const [certified, setCertified] = useState(false);
  const [state, setState] = useState<LoadState>('loading');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setState('loading');
    const [progressRes, certRes] = await Promise.all([
      supabase.from('partner_academy_progress').select('lesson_id').eq('user_id', user.id),
      supabase.from('partner_certifications').select('user_id').eq('user_id', user.id).maybeSingle(),
    ]);
    if (progressRes.error || certRes.error) {
      setState('error');
      return;
    }
    setStored(new Set((progressRes.data ?? []).map((r) => r.lesson_id as string)));
    setCertified(Boolean(certRes.data));
    setState('ready');
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (itemId: string) => {
    if (!user || busyId || !SELF_ITEM_IDS.includes(itemId)) return;
    const key = toStoredId(itemId);
    const wasDone = stored.has(key);
    setBusyId(itemId);
    const optimistic = new Set(stored);
    if (wasDone) optimistic.delete(key);
    else optimistic.add(key);
    setStored(optimistic);

    const { error } = wasDone
      ? await supabase.from('partner_academy_progress').delete().eq('user_id', user.id).eq('lesson_id', key)
      : await supabase.from('partner_academy_progress').insert({ user_id: user.id, lesson_id: key });

    // 23505 = the row already exists (double submit from another tab): the end state is what the user asked for.
    if (error && error.code !== '23505') {
      setStored(stored);
      toast('Could not save that change. Try again.', 'error');
    }
    setBusyId(null);
  };

  const progress = computeEnablementProgress(stored, certified);

  return (
    <Card className="mt-6" aria-labelledby="enablement-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="enablement-heading" className="text-sm font-semibold text-text-primary">Your enablement checklist</h2>
        {state === 'ready' && (
          <p className="text-xs text-text-secondary" aria-live="polite">
            {progress.doneCount} of {progress.totalCount} done
          </p>
        )}
      </div>

      {state === 'loading' && <p className="mt-3 text-sm text-text-secondary">Loading your checklist…</p>}

      {state === 'error' && (
        <div className="mt-3">
          <p className="text-sm text-text-secondary" role="alert">We could not load your checklist.</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => void load()}>Try again</Button>
        </div>
      )}

      {state === 'ready' && (
        <>
          <div
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-bg-primary"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            aria-label="Enablement progress"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${progress.percent}%` }} />
          </div>

          <ul className="mt-4 divide-y divide-border">
            {progress.items.map((item) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                {item.kind === 'self' ? (
                  <label className="focus-ring flex min-h-11 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={item.done}
                      disabled={busyId === item.id}
                      onChange={() => void toggle(item.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                    />
                    <span>
                      <span className="block text-sm font-medium text-text-primary">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-text-secondary">{item.detail}</span>
                    </span>
                  </label>
                ) : (
                  <div className="flex min-h-11 items-start gap-3">
                    {item.done ? (
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                    ) : (
                      <Circle size={16} className="mt-0.5 shrink-0 text-graphic-muted" aria-hidden="true" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-text-primary">
                        {item.title}
                        <span className="sr-only">{item.done ? ' (done)' : ' (not done)'}</span>
                        {item.progressLabel && <span className="font-normal text-text-secondary"> · {item.progressLabel}</span>}
                      </span>
                      <span className="mt-0.5 block text-xs text-text-secondary">{item.detail}</span>
                      {!item.done && (
                        <Link to="/partner-portal/certification" className="focus-ring mt-1 inline-block text-xs font-semibold text-accent">
                          Open Certification
                        </Link>
                      )}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
