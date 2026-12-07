/**
 * Owner-facing switch for the training-data pledge (allow_model_improvement, default OFF).
 * Rendered inside Data governance. Team members see the state read-only; only the account owner can change it.
 */
import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Switch } from '@/components/ui/Switch';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { fetchModelImprovementSetting, saveModelImprovementSetting, type ModelImprovementSetting } from '@/lib/modelImprovement';
import { PIPELINES } from '@/lib/dataPromise/registry';

const GATED = PIPELINES.filter((p) => p.scope === 'cross_account_learning');

export function ModelImprovementCard() {
  const { toast } = useToast();
  const [setting, setSetting] = useState<ModelImprovementSetting | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOn, setConfirmOn] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    fetchModelImprovementSetting().then(setSetting).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const apply = async (next: boolean) => {
    setSaving(true);
    try {
      setSetting(await saveModelImprovementSetting(next));
      toast(next ? 'Model improvement turned on' : 'Model improvement turned off', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save this setting', 'error');
    } finally {
      setSaving(false);
      setConfirmOn(false);
    }
  };

  const on = setting?.allow_model_improvement === true;
  return (
    <section aria-labelledby="mi-title" className="rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} className="text-accent" aria-hidden="true" />
        <h2 id="mi-title" className="text-base font-semibold text-text-primary">Help improve Vireek</h2>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-text-secondary">
        Off by default. While it is off, your calls, transcripts and outcomes are not used to improve anything that serves other accounts
        or Vireek&apos;s own models, priors and benchmarks. Features that work only on your own account keep working.{' '}
        <a className="focus-ring rounded text-accent underline" href="/data-promise">Read the data promise</a>.
      </p>
      <div className="mt-4">
        {failed && (
          <p role="alert" className="text-sm text-danger">
            We couldn&apos;t load this setting. <button type="button" className="focus-ring rounded underline" onClick={load}>Try again</button>
          </p>
        )}
        {!setting && !failed && <div className="h-10 animate-pulse rounded-xl bg-bg-tertiary" aria-hidden="true" />}
        {setting && (
          <Switch
            checked={on}
            loading={saving}
            disabled={!setting.is_owner}
            disabledReason="Only the account owner can change this."
            label="Allow Vireek to use my account's calls and outcomes to improve its models"
            hint={on ? 'On. You can turn it off at any time.' : 'Off.'}
            onChange={(next) => (next ? setConfirmOn(true) : void apply(false))}
          />
        )}
      </div>
      <ConfirmDialog
        open={confirmOn}
        title="Turn on model improvement?"
        description={`This lets ${GATED.length} cross-account learning pipelines include your account: ${GATED.map((p) => p.label).join(', ')}. Each also keeps its own existing consent and privacy thresholds. Turning it off later excludes your data from the next build; aggregates already built cannot be taken apart.`}
        confirmLabel="Turn on"
        onConfirm={() => apply(true)}
        onCancel={() => setConfirmOn(false)}
      />
    </section>
  );
}
