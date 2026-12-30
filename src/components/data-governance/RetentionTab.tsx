import { useEffect, useState } from 'react';
import { GOVERNABLE_DATASETS, fetchRetentionPolicies, saveRetentionPolicy, type RetentionPolicy } from '@/lib/dataGovernance';
import { ANONYMIZABLE, STEP_DAYS, countRecords, isChanged, isDestructive, isEnforced, normalizeDays, toDraft, toPatch, type DatasetId, type Draft } from '@/lib/dataGovernanceHub';
import { formatNumber } from '@/lib/format';
import { useToast } from '@/contexts/ToastContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Btn, Card, ConfirmBtn, Loadable, inputClass, useLoad } from './ui';

/** number = estimate, null = counting, 'error' = unavailable */
type Impact = number | null | 'error';

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-touch items-center gap-2 text-sm text-text-secondary">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Row({ id, ownerId, draft, changed, onChange, onImpact, impact }: { id: DatasetId; ownerId: string; draft: Draft; changed: boolean; impact: Impact; onChange: (d: Draft) => void; onImpact: (id: DatasetId, v: Impact) => void }) {
  const t = useDataGovernanceT();
  const name = t(`datasets.${id}`);
  const days = isEnforced(draft) ? draft.days : null;

  useEffect(() => {
    if (!changed || days === null) return;
    let live = true;
    onImpact(id, null);
    const timer = setTimeout(() => {
      countRecords(id, ownerId, days)
        .then((n) => live && onImpact(id, n))
        .catch(() => live && onImpact(id, 'error'));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, ownerId, days, changed, onImpact]);

  const step = (delta: number) => onChange({ ...draft, days: normalizeDays((draft.days ?? 365) + delta) });

  return (
    <Card title={name}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-2">
          <Btn aria-label={t('retention.shorter')} onClick={() => step(-STEP_DAYS)}>−</Btn>
          <input type="number" min={1} aria-label={t('retention.daysFor', { name })} placeholder={t('common.indefinite')} value={draft.days ?? ''} onChange={(e) => onChange({ ...draft, days: e.target.value ? normalizeDays(Number(e.target.value)) : null })} className={`${inputClass} w-32`} />
          <Btn aria-label={t('retention.longer')} onClick={() => step(STEP_DAYS)}>+</Btn>
        </div>
        <Check label={t('retention.auto')} checked={draft.auto} onChange={(auto) => onChange({ ...draft, auto })} />
        {ANONYMIZABLE.has(id) ? (
          <Check label={t('retention.anonymize')} checked={draft.anonymize} onChange={(anonymize) => onChange({ ...draft, anonymize })} />
        ) : (
          <span className="text-sm text-text-secondary">{t('retention.deleteOnly')}</span>
        )}
        <Check label={t('common.hold')} checked={draft.hold} onChange={(hold) => onChange({ ...draft, hold })} />
      </div>
      {draft.hold && <input aria-label={t('retention.reason')} placeholder={t('retention.reason')} value={draft.reason} maxLength={500} onChange={(e) => onChange({ ...draft, reason: e.target.value })} className={`${inputClass} mt-2`} />}
      {changed && days !== null && (
        <p role="status" className="mt-2 text-sm text-warning">
          {t('retention.impact')}: {impact === 'error' ? t('retention.unknown') : impact === null ? t('retention.counting') : t('retention.affected', { n: formatNumber(impact) })}
        </p>
      )}
    </Card>
  );
}

function Editor({ ownerId, policies, reload }: { ownerId: string; policies: RetentionPolicy[]; reload: () => Promise<void> }) {
  const t = useDataGovernanceT();
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Partial<Record<DatasetId, Draft>>>({});
  const [impacts, setImpacts] = useState<Partial<Record<DatasetId, Impact>>>({});
  const [busy, setBusy] = useState(false);
  const [onImpact] = useState(() => (id: DatasetId, v: Impact) => setImpacts((prev) => ({ ...prev, [id]: v })));

  const byId = new Map(policies.map((p) => [p.dataset, p]));
  const saved = (id: DatasetId) => toDraft(byId.get(id));
  const changed = GOVERNABLE_DATASETS.map((d) => d.id).filter((id) => {
    const d = drafts[id];
    return d !== undefined && isChanged(saved(id), d);
  });
  const risky = changed.filter((id) => isDestructive(id, saved(id), drafts[id] as Draft));
  const blocked = risky.some((id) => typeof impacts[id] !== 'number');
  const total = risky.reduce((sum, id) => sum + (typeof impacts[id] === 'number' ? (impacts[id] as number) : 0), 0);

  const apply = async () => {
    setBusy(true);
    try {
      for (const id of changed) {
        await saveRetentionPolicy(ownerId, id, toPatch(drafts[id] as Draft), byId.get(id)?.id);
      }
      await reload();
      setDrafts({});
      toast(t('retention.saved'), 'success');
    } catch {
      await reload();
      toast(t('retention.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-text-secondary">{t('retention.intro')}</p>
      <fieldset disabled={busy} className="space-y-3">
        {GOVERNABLE_DATASETS.map(({ id }) => (
          <Row key={id} id={id} ownerId={ownerId} draft={drafts[id] ?? saved(id)} changed={changed.includes(id)} impact={impacts[id] ?? null} onImpact={onImpact} onChange={(d) => setDrafts((prev) => ({ ...prev, [id]: d }))} />
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        {risky.length ? (
          <ConfirmBtn key={`${total}-${changed.join()}`} variant="primary" disabled={busy || blocked} label={t('retention.apply')} confirmLabel={t('retention.confirm', { n: formatNumber(total) })} onConfirm={() => void apply()} />
        ) : (
          <Btn variant="primary" disabled={busy || !changed.length} onClick={() => void apply()}>{t('retention.apply')}</Btn>
        )}
        <Btn disabled={busy || !changed.length} onClick={() => setDrafts({})}>{t('retention.discard')}</Btn>
      </div>
      <p className="text-xs text-text-secondary">{t('retention.note')}</p>
    </div>
  );
}

export function RetentionTab({ ownerId }: { ownerId: string }) {
  const state = useLoad(fetchRetentionPolicies);
  return <Loadable state={state}>{(policies) => <Editor ownerId={ownerId} policies={policies} reload={state.reload} />}</Loadable>;
}
