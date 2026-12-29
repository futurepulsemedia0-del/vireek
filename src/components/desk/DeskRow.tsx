import { factorLabel, type Tr } from '@/lib/callQueueI18n';
import { dueState, isAfterHours, type DeskItem } from '@/lib/desk';
import { formatDateTime, formatNumber, formatRelativeTime } from '@/lib/format';

export const PANEL = 'rounded-xl border border-border bg-bg-secondary shadow-card dark:shadow-card-dark';
export const BTN = 'focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-strong bg-bg-secondary px-3 text-sm font-medium text-text-primary transition-transform duration-fast ease-out-expo active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none';
export const BTN_PRIMARY = `${BTN} !border-transparent !bg-cta-fill !text-on-cta`;
export const BTN_QUIET = `${BTN} !border-transparent !bg-transparent !text-text-secondary`;
const CHIP = 'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium';
const TONE = {
  neutral: 'border-border bg-bg-tertiary text-text-secondary',
  overdue: 'border-danger-subtle-border bg-danger-subtle text-danger-text',
  soon: 'border-accent-subtle-border bg-accent-subtle text-accent-text',
  later: 'border-success-subtle-border bg-success-subtle text-success-text',
  warn: 'border-warning-subtle-border bg-warning-subtle text-warning-text',
};
/* Shape as well as colour, so status never depends on colour alone. */
const SHAPE = { overdue: <rect x="1.5" y="1.5" width="9" height="9" />, soon: <path d="M6 1l5.5 10h-11z" />, later: <circle cx="6" cy="6" r="4.5" /> };

export interface DeskText { t: Tr; queueT: Tr }

export const itemTitle = (item: DeskItem, { queueT }: DeskText) =>
  item.queue ? `${queueT(`reason.${item.queue.reason}`)} · ${item.who}` : item.who ? `${item.title} · ${item.who}` : item.title;

export function DeskChips({ item, now, text }: { item: DeskItem; now: number; text: DeskText }) {
  const { t } = text;
  const due = dueState(item.dueAt, now);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className={`${CHIP} ${TONE.neutral}`}>{t(`kind.${item.kind}`)}</span>
      {due !== 'none' && (
        <span className={`${CHIP} ${TONE[due]}`}>
          <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">{SHAPE[due]}</svg>
          {t(`status.${due}`)}
        </span>
      )}
      {isAfterHours(item.dueAt) && <span className={`${CHIP} ${TONE.warn}`}>{t('afterHours')}</span>}
      {item.promise?.category === 'pricing' && <span className={`${CHIP} ${TONE.warn}`}>{t('money')}</span>}
      {item.dueAt && (
        <span className="text-xs tabular-nums text-text-muted">
          {t('due', { t: formatDateTime(item.dueAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })} · {formatRelativeTime(item.dueAt, now)}
        </span>
      )}
    </div>
  );
}

export function Why({ item, text }: { item: DeskItem; text: DeskText }) {
  const label = (l: string) => (l.startsWith('desk.') ? text.t(`factor.${l.slice(5)}`) : factorLabel(text.queueT, l));
  return (
    <p className="mt-1 text-xs text-text-secondary">
      {item.factors.map((f) => `${label(f.label)} ${f.points > 0 ? '+' : ''}${formatNumber(f.points)}`).join(' · ')}
    </p>
  );
}
