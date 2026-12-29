import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, Phone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { BTN, BTN_PRIMARY, BTN_QUIET, DeskChips, itemTitle, PANEL, Why, type DeskText } from '@/components/desk/DeskRow';
import { CadenceView, PromisesView, TeamView } from '@/components/desk/DeskViews';
import { OutcomePicker } from '@/components/desk/OutcomePicker';
import { useDesk } from '@/hooks/useDesk';
import { useCallQueueT } from '@/i18n/callQueueNamespace';
import { useDeskT } from '@/i18n/deskNamespace';
import { snoozeUntilFor, telHref, type QueueOutcome } from '@/lib/callQueue';
import { logQueueOutcome, releaseSendKey } from '@/lib/callQueueData';
import type { DeskItem } from '@/lib/desk';
import { formatNumber } from '@/lib/format';
import { resolvePromise } from '@/lib/promises';
import { completeTask } from '@/lib/tasksApi';
import { supabase } from '@/lib/supabase';

const TABS = ['today', 'promises', 'cadence', 'team'] as const;
const DAY = 86_400_000;

function readIds(key: string): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? '[]') as string[]; } catch { return []; }
}

export function DeskPage() {
  const { user, profile, isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const t = useDeskT();
  const { t: queueT } = useCallQueueT();
  const text: DeskText = { t, queueT };
  const allowed = isOwner || permissions.can_view_all_jobs;
  const userId = user?.id ?? '';
  const onError = useCallback(() => toast(t('saveError'), 'error'), [toast, t]);
  const desk = useDesk({ userId, selfName: profile?.full_name || user?.email || '', isManager: isOwner || permissions.can_manage_team, enabled: allowed && !!userId, onError });

  const [params, setParams] = useSearchParams();
  const tab = TABS.find((k) => k === params.get('tab')) ?? 'today';
  const [cursor, setCursor] = useState(0);
  const [focus, setFocus] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const keptKey = `vireek.desk.kept.${userId}`;
  const [kept, setKept] = useState(() => readIds(keptKey));

  const { items, now, commit, snooze } = desk;
  const cur = Math.min(cursor, Math.max(0, items.length - 1));
  const next: DeskItem | undefined = items[cur];
  const chosen = items.filter((i) => selected.has(i.id));
  const fresh = items.filter((i) => i.promise && i.promise.origin !== 'callback_policy' && i.promise.call_id && now - Date.parse(i.promise.created_at) < DAY && !kept.includes(i.promise.id));

  const done = useCallback((item: DeskItem) => {
    if (item.queue) { setPicking(item.id); return; }
    commit([item.id], async () => {
      if (item.promise) await resolvePromise(item.promise.id, 'fulfilled', '');
      else if (item.task) await completeTask(item.task);
    });
  }, [commit]);

  const logOutcome = (item: DeskItem, outcome: QueueOutcome) => {
    const q = item.queue;
    if (!q) return;
    if (outcome === 'do_not_contact' && !window.confirm(t('confirmDnc', { name: q.customerName }))) return;
    setPicking(null);
    commit([item.id], async () => {
      await logQueueOutcome({ item: q, outcome, channel: 'call', snoozeUntil: snoozeUntilFor(outcome) });
      releaseSendKey(q.key);
    });
  };

  const bulkDone = () => {
    const list = chosen.filter((i) => !i.queue);
    commit(list.map((i) => i.id), async () => {
      for (const i of list) {
        if (i.promise) await resolvePromise(i.promise.id, 'fulfilled', '');
        else if (i.task) await completeTask(i.task);
      }
    });
    setSelected(new Set());
  };

  const assign = async (assigneeId: string) => {
    const person = desk.assignees.find((a) => a.userId === assigneeId);
    const ids = chosen.flatMap((i) => (i.task ? [i.task.id] : []));
    if (!person || ids.length === 0) return;
    const { error } = await supabase.from('tasks').update({ assigned_to: person.userId, assigned_to_name: person.name }).in('id', ids);
    if (error) { onError(); return; }
    setSelected(new Set());
    await desk.reload();
  };

  const keep = (id: string) => {
    const list = [...kept, id].slice(-200);
    setKept(list);
    try { localStorage.setItem(keptKey, JSON.stringify(list)); } catch { /* kept for this visit only */ }
  };

  useEffect(() => {
    if (tab !== 'today') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || el.closest('input,select,textarea,[contenteditable="true"],[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k === 'j') setCursor(Math.min(cur + 1, Math.max(0, items.length - 1)));
      else if (k === 'k') setCursor(Math.max(0, cur - 1));
      else if (k === 'f') setFocus((f) => !f);
      else if (k === 'e' && next) done(next);
      else if (k === 's' && next) snooze([next.id]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, cur, items.length, next, done, snooze]);

  if (!allowed) {
    return (
      <DashboardLayout activeLabel="Work Desk">
        <EmptyState icon={Lock} title={t('title')} description={t('noAccess')} />
      </DashboardLayout>
    );
  }

  const actions = (item: DeskItem) => (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={BTN_PRIMARY} onClick={() => done(item)}>{t('done')} <kbd>E</kbd></button>
        <button type="button" className={BTN} onClick={() => snooze([item.id])}>{t('snooze')} <kbd>S</kbd></button>
        {item.phone && <a className={BTN} href={telHref(item.phone)}><Phone size={14} aria-hidden="true" /> {t('call')}</a>}
        {item.queue?.ctaHref && <Link className={BTN_QUIET} to={item.queue.ctaHref}>{t('open')}</Link>}
      </div>
      {picking === item.id && <OutcomePicker text={text} onPick={(o) => logOutcome(item, o)} onCancel={() => setPicking(null)} />}
    </>
  );

  return (
    <DashboardLayout activeLabel="Work Desk">
      <div className="mx-auto max-w-6xl pb-24">
        <header className="mb-4 flex items-center gap-3">
          <SarahOrb state="idle" size={40} decorative />
          <div>
            <h1 className="text-xl font-semibold text-text-primary">{t('title')}</h1>
            {desk.snapshot?.businessName && <p className="text-sm text-text-secondary">{desk.snapshot.businessName}</p>}
          </div>
        </header>

        <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border" aria-label={t('title')}>
          {TABS.map((k) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setParams(k === 'today' ? {} : { tab: k })}
              className={`focus-ring min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-medium ${tab === k ? 'border-cta-fill text-text-primary' : 'border-transparent text-text-secondary'}`}>
              {t(`tabs.${k}`)}
            </button>
          ))}
        </nav>

        {!desk.online && <p role="status" className="mb-4 rounded-lg border border-warning-subtle-border bg-warning-subtle p-3 text-sm text-warning-text">{t('offline')}</p>}
        {desk.failed.length > 0 && (
          <p role="alert" className="mb-4 rounded-lg border border-warning-subtle-border bg-warning-subtle p-3 text-sm text-warning-text">
            {t('partial', { list: desk.failed.map((s) => t(`source.${s}`)).join(', ') })}
          </p>
        )}

        {desk.status === 'loading' ? (
          <div className="space-y-2" aria-busy="true" aria-label={t('loading')}>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : desk.status === 'error' ? (
          <div className={`${PANEL} p-4`}>
            <h2 className="text-base font-semibold text-text-primary">{t('error.title')}</h2>
            <p className="mb-3 text-sm text-text-secondary">{t('error.body')}</p>
            <button type="button" className={BTN_PRIMARY} onClick={() => void desk.reload()}>{t('error.retry')}</button>
          </div>
        ) : tab === 'promises' ? (
          <PromisesView items={items} now={now} text={text} onDone={done} />
        ) : tab === 'cadence' ? (
          <CadenceView items={items} now={now} text={text} closedQueueAt={desk.closedQueueAt} promises={desk.promises} tasks={desk.tasks} />
        ) : tab === 'team' ? (
          <TeamView tasks={desk.tasks} assignees={desk.assignees} now={now} text={text} />
        ) : (
          <>
            {fresh.length > 0 && (
              <section className={`${PANEL} mb-5`}>
                <div className="flex items-start gap-3 p-4">
                  <SarahOrb state="handoff" size={40} decorative />
                  <div>
                    <h2 className="text-base font-semibold text-text-primary">{t('sarah.title')}</h2>
                    <p className="text-sm text-text-secondary">{t('sarah.body')}</p>
                  </div>
                </div>
                {fresh.map((i) => (
                  <div key={i.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-border px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium text-text-primary">{itemTitle(i, text)}</p>
                      <DeskChips item={i} now={now} text={text} />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className={BTN_PRIMARY} onClick={() => i.promise && keep(i.promise.id)}>{t('sarah.keep')}</button>
                      <button type="button" className={BTN} onClick={() => commit([i.id], () => resolvePromise(i.promise!.id, 'cancelled', ''))}>{t('dismiss')}</button>
                    </div>
                  </div>
                ))}
                <p className="px-4 pb-3 text-xs text-text-muted">{t('sarah.note')}</p>
              </section>
            )}

            {!next ? (
              <div className={`${PANEL} p-6`}>
                <h2 className="text-base font-semibold text-text-primary">{t('empty.title')}</h2>
                <p className="text-sm text-text-secondary">{t('empty.body')}</p>
              </div>
            ) : (
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <aside className={`${PANEL} p-4 lg:order-2`} aria-label={t('next')}>
                  <p className="text-sm text-text-secondary">{t('next')}</p>
                  <p className="my-2 break-words font-display text-2xl text-text-primary">{itemTitle(next, text)}</p>
                  <DeskChips item={next} now={now} text={text} />
                  <p className="mt-3 text-xs font-semibold text-text-primary">{t('why')}</p>
                  <Why item={next} text={text} />
                  {actions(next)}
                </aside>

                <section className={`${PANEL} lg:order-1`} aria-label={t('tabs.today')}>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <h2 className="text-base font-semibold text-text-primary">{t('left', { n: formatNumber(items.length) })}</h2>
                    <button type="button" className={BTN_QUIET} aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? t('list') : t('focus')} <kbd>F</kbd></button>
                  </div>
                  {chosen.length > 0 && (
                    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-y border-cta-subtle-border bg-cta-subtle px-4 py-2">
                      <b className="text-sm text-text-primary">{t('selected', { n: formatNumber(chosen.length) })}</b>
                      {chosen.some((i) => !i.queue) && <button type="button" className={BTN} onClick={bulkDone}>{t('done')}</button>}
                      <button type="button" className={BTN} onClick={() => { snooze(chosen.map((i) => i.id)); setSelected(new Set()); }}>{t('snooze')}</button>
                      {chosen.some((i) => i.task) && desk.assignees.length > 1 && (
                        <select aria-label={t('assign')} value="" onChange={(e) => void assign(e.target.value)} className="focus-ring min-h-[44px] rounded-lg border border-border-strong bg-bg-secondary px-2 text-sm text-text-primary">
                          <option value="">{t('assign')}</option>
                          {desk.assignees.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
                        </select>
                      )}
                      <button type="button" className={BTN_QUIET} onClick={() => setSelected(new Set())}>{t('clear')}</button>
                    </div>
                  )}
                  {!focus && (
                    <ul>
                      {items.map((i, x) => (
                        <li key={i.id} aria-current={x === cur ? 'true' : undefined} className={`flex gap-3 border-t border-border px-4 py-3 ${x === cur ? 'border-s-4 border-s-cta-fill bg-cta-subtle' : ''}`}>
                          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-cta-fill" aria-label={t('select', { title: itemTitle(i, text) })} checked={selected.has(i.id)}
                            onChange={() => setSelected((s) => { const n = new Set(s); if (!n.delete(i.id)) n.add(i.id); return n; })} />
                          <div className="min-w-0 flex-1">
                            <button type="button" className="focus-ring break-words text-start text-sm font-medium text-text-primary" onClick={() => setCursor(x)}>{itemTitle(i, text)}</button>
                            <DeskChips item={i} now={now} text={text} />
                            <Why item={i} text={text} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
            <p className="mt-4 text-xs text-text-muted">{t('keys')}</p>
          </>
        )}

        {desk.canUndo && (
          <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-surface-inverse p-3 text-sm text-on-inverse">
            <span>{t('saving')}</span>
            <button type="button" className="focus-ring min-h-[44px] rounded-lg border border-border-inverse px-3 font-medium" onClick={desk.undo}>{t('undo')}</button>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
