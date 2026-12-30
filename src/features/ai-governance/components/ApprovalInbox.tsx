import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Undo2, X } from 'lucide-react';
import type { Decision, PendingAction } from '../types';
import { bulkEligible, isExpired } from '../model';
import { actionLabel } from '../api.map';
import type { LastDecision } from '../useGovernance';
import { btn, btnDanger, btnPrimary, card, Tag, useFormat } from '../ui';

interface Props {
  items: PendingAction[]; canDecide: boolean; now: Date; last: LastDecision | null;
  onDecide: (ids: string[], d: Decision) => void; onUndo: () => void;
}
export function ApprovalInbox({ items, canDecide, now, last, onDecide, onUndo }: Props) {
  const { t } = useTranslation('aigov'); const f = useFormat();
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const eligible = items.filter((a) => bulkEligible(a, now));
  const chosen = eligible.filter((a) => sel.has(a.id)).map((a) => a.id);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = eligible.length > 0 && chosen.length === eligible.length;

  return (
    <section aria-labelledby="inbox-h" className="space-y-3">
      <h2 id="inbox-h" className="text-base font-semibold">
        {t('inbox.title')} <span className="font-normal text-[rgb(var(--text-secondary))]">· {t('inbox.count', { count: items.length })}</span>
      </h2>
      <div role="status" aria-live="polite">
        {last && (
          <div className={`${card} flex flex-wrap items-center justify-between gap-2`}>
            <span>{t(last.d === 'approve' ? 'inbox.decidedApprove' : 'inbox.decidedReject', { count: last.ids.length })}</span>
            <button type="button" className={btn} onClick={onUndo}><Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />{t('inbox.undo')}</button>
          </div>
        )}
      </div>
      {!canDecide && <p><Tag tone="wait">{t('inbox.noPermission')}</Tag></p>}
      {items.length === 0 ? <div className={card}>{t('inbox.empty')}</div> : (
        <>
          {canDecide && eligible.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-5 accent-[rgb(var(--cta-fill))]" checked={allOn}
                  onChange={() => setSel(allOn ? new Set() : new Set(eligible.map((a) => a.id)))} />{t('inbox.selectAll')}
              </label>
              <button type="button" className={btnPrimary} disabled={chosen.length === 0}
                onClick={() => { onDecide(chosen, 'approve'); setSel(new Set()); }}>
                {t('inbox.approveSelected', { count: chosen.length })}
              </button>
              <span className="text-xs text-[rgb(var(--text-secondary))]">{t('inbox.bulkSkip')}</span>
            </div>
          )}
          <ul className="space-y-2">
            {items.map((a) => {
              const expired = isExpired(a, now);
              return (
                <li key={a.id} className={`${card} flex flex-wrap items-start gap-3`}>
                  {canDecide && a.reversible && !expired && (
                    <input type="checkbox" className="mt-1 size-5 accent-[rgb(var(--cta-fill))]" aria-label={`${actionLabel(a.type)} ${a.id}`}
                      checked={sel.has(a.id)} onChange={() => toggle(a.id)} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{actionLabel(a.type)}</p>
                    <p className="text-sm text-[rgb(var(--text-secondary))]">{t('inbox.why')}: {a.reason || t('inbox.noReason')}</p>
                    {a.summary && <p className="mt-1 break-words text-sm">{a.summary}</p>}
                    <p className="mt-1 flex flex-wrap gap-2 text-xs text-[rgb(var(--text-muted))]">
                      <span>{a.id} · {f.date(a.createdAt)}</span>
                      {!a.reversible && <Tag tone="no">{t('inbox.irreversible')}</Tag>}
                      {expired && <Tag tone="wait">{t('inbox.expired')}</Tag>}
                    </p>
                  </div>
                  {canDecide && !expired && (confirmId === a.id ? (
                    <div role="alertdialog" aria-label={t('inbox.confirmTitle')} className="w-full" onKeyDown={(e) => { if (e.key === 'Escape') setConfirmId(null); }}>
                      <p className="mb-2 text-sm font-medium">{t('inbox.confirmTitle')}</p>
                      <div className="flex gap-2">
                        <button type="button" autoFocus className={btnDanger} onClick={() => { setConfirmId(null); onDecide([a.id], 'approve'); }}>{t('inbox.confirm')}</button>
                        <button type="button" className={btn} onClick={() => setConfirmId(null)}>{t('inbox.cancel')}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button type="button" className={btn} onClick={() => onDecide([a.id], 'reject')}><X size={16} strokeWidth={1.5} aria-hidden="true" />{t('inbox.reject')}</button>
                      <button type="button" className={btnPrimary} onClick={() => (a.reversible ? onDecide([a.id], 'approve') : setConfirmId(a.id))}>
                        <Check size={16} strokeWidth={1.5} aria-hidden="true" />{t('inbox.approve')}
                      </button>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
