import { OUTCOME_META, type QueueOutcome } from '@/lib/callQueue';
import { BTN, BTN_QUIET, type DeskText } from './DeskRow';

/** A follow-up is only "done" once we know what happened: the outcome goes to the append-only call log. */
export function OutcomePicker({ text, onPick, onCancel }: { text: DeskText; onPick: (o: QueueOutcome) => void; onCancel: () => void }) {
  return (
    <div role="group" aria-label={text.t('outcomeTitle')} className="mt-3 rounded-lg border border-border bg-bg-primary p-3">
      <p className="mb-2 text-sm font-semibold text-text-primary">{text.t('outcomeTitle')}</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(OUTCOME_META) as QueueOutcome[]).map((o, i) => (
          <button key={o} type="button" autoFocus={i === 0} className={BTN} onClick={() => onPick(o)}>{text.queueT(`outcome.${o}`)}</button>
        ))}
        <button type="button" className={BTN_QUIET} onClick={onCancel}>{text.t('cancel')}</button>
      </div>
    </div>
  );
}
