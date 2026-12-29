import { Link } from 'react-router-dom';
import { dueState, teamLoad, yesterdayStats, type DeskItem } from '@/lib/desk';
import type { Promise_ } from '@/lib/promises';
import type { TaskItem } from '@/lib/tasks';
import type { Assignee } from '@/lib/tasksApi';
import { formatNumber } from '@/lib/format';
import { BTN, DeskChips, itemTitle, PANEL, type DeskText } from './DeskRow';

export function PromisesView({ items, now, text, onDone }: { items: DeskItem[]; now: number; text: DeskText; onDone: (i: DeskItem) => void }) {
  const { t } = text;
  const list = items.filter((i) => i.kind === 'promise').sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'));
  const count = (s: string) => list.filter((i) => dueState(i.dueAt, now) === s).length;
  return (
    <section className={PANEL}>
      <div className="p-4">
        <h2 className="text-base font-semibold text-text-primary">{t('promises.title')}</h2>
        <p className="text-sm text-text-secondary">{t('promises.sub', { a: formatNumber(list.length - count('overdue')), n: formatNumber(count('soon')), b: formatNumber(count('overdue')) })}</p>
      </div>
      {list.length === 0 && <p className="px-4 pb-4 text-sm text-text-secondary">{t('promises.empty')}</p>}
      <ul>
        {list.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium text-text-primary">{itemTitle(i, text)}</p>
              <DeskChips item={i} now={now} text={text} />
            </div>
            <button type="button" className={BTN} onClick={() => onDone(i)}>{t('done')}</button>
          </li>
        ))}
      </ul>
      <div className="border-t border-border p-4"><Link className={BTN} to="/dashboard/promises">{t('promises.all')}</Link></div>
    </section>
  );
}

export function CadenceView(props: { items: DeskItem[]; now: number; text: DeskText; closedQueueAt: string[]; promises: Promise_[]; tasks: TaskItem[] }) {
  const { items, now, text } = props;
  const { t } = text;
  const stats = yesterdayStats(props.closedQueueAt, props.promises, props.tasks, now);
  const blockers = items.filter((i) => dueState(i.dueAt, now) === 'overdue');
  const heading = 'mt-4 text-sm font-semibold text-text-primary';
  return (
    <section className={`${PANEL} max-w-3xl p-4`}>
      <h2 className="text-base font-semibold text-text-primary">{t('cadence.title')}</h2>
      <p className="text-sm text-text-secondary">{t('cadence.sub')}</p>
      <h3 className={heading}>{t('cadence.yesterday')}</h3>
      <p className="text-sm text-text-primary">{t('cadence.yesterdayLine', { n: formatNumber(stats.closed), p: formatNumber(stats.kept) })}</p>
      <h3 className={heading}>{t('cadence.today')}</h3>
      <ol className="list-decimal ps-5 text-sm text-text-primary">{items.slice(0, 3).map((i) => <li key={i.id}>{itemTitle(i, text)}</li>)}</ol>
      <h3 className={heading}>{t('cadence.blockers')}</h3>
      {blockers.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('cadence.noBlockers')}</p>
      ) : (
        <ul className="list-disc ps-5 text-sm text-text-primary">{blockers.map((i) => <li key={i.id}>{itemTitle(i, text)}</li>)}</ul>
      )}
      <Link className={`${BTN} mt-4`} to="/dashboard/cadence">{t('cadence.weekly')}</Link>
    </section>
  );
}

export function TeamView({ tasks, assignees, now, text }: { tasks: TaskItem[]; assignees: Assignee[]; now: number; text: DeskText }) {
  const { t } = text;
  const load = teamLoad(tasks, assignees, now);
  return (
    <section className={`${PANEL} max-w-2xl p-4`}>
      <h2 className="text-base font-semibold text-text-primary">{t('team.title')}</h2>
      <p className="text-sm text-text-secondary">{t('team.sub', { n: formatNumber(load.unassigned) })}</p>
      {load.rows.map((r) => (
        <div key={r.userId} className="mt-4">
          <div className="flex justify-between gap-3 text-sm">
            <span className="text-text-primary">{r.name}</span>
            <span className="tabular-nums text-text-secondary">{t('team.row', { n: formatNumber(r.open), o: formatNumber(r.overdue) })}</span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-md bg-bg-tertiary" aria-hidden="true">
            <div className="h-full rounded-md bg-viz-2" style={{ width: `${(r.open / load.max) * 100}%` }} />
          </div>
        </div>
      ))}
      <Link className={`${BTN} mt-4`} to="/dashboard/tasks">{t('team.manage')}</Link>
    </section>
  );
}
