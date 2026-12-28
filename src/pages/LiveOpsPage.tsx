import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Inbox, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { CallWall } from '@/components/liveOps/CallWall';
import { CustomerInbox } from '@/components/liveOps/CustomerInbox';
import { PeekPanel } from '@/components/liveOps/PeekPanel';
import { VoiceOrb, orbStateFor } from '@/components/liveOps/VoiceOrb';
import { Chip, DueChip, KindChip, Segmented, panelClass } from '@/components/liveOps/shared';
import { useLiveOpsData } from '@/components/liveOps/useLiveOpsData';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/contexts/AuthContext';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { formatElapsed, partitionLiveCalls, LIVE_INTENT_LABELS } from '@/lib/liveCalls';
import { buildOpsFeed, filterFeed, moveSelection, type OpsFilter, type OpsItem } from '@/lib/liveOps';
import { formatMessageTime } from '@/lib/unifiedInbox';

type View = 'console' | 'wall' | 'inbox';
const VIEWS: View[] = ['console', 'wall', 'inbox'];
const PAGE = 60;

export function LiveOpsPage() {
  const { t } = useLiveOpsT();
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const accountOwnerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const canSeeCalls = isOwner || !!permissions.can_manage_numbers;
  const { snapshot, calls, callsFailed, loading, offline, reload } = useLiveOpsData(accountOwnerId, canSeeCalls);

  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const view: View = VIEWS.find((v) => v === params.get('view')) ?? 'console';
  const tv = view === 'wall' && params.get('tv') === '1';
  const go = (next: View, tvMode = false) => setParams(tvMode ? { view: next, tv: '1' } : { view: next }, { replace: true });

  const [filter, setFilter] = useState<OpsFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [takeOverRequest, setTakeOverRequest] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const lastG = useRef(0);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const active = useMemo(() => partitionLiveCalls(calls, nowMs).active, [calls, nowMs]);
  const feed = useMemo(
    () => buildOpsFeed({ liveCalls: calls, queue: snapshot.queue, messages: snapshot.messages, voicemails: snapshot.voicemails, triage: snapshot.triage }, nowMs),
    [calls, snapshot, nowMs],
  );
  const filtered = useMemo(() => filterFeed(feed, filter), [feed, filter]);
  const shown = filtered.slice(0, limit);
  // The open item stays open while the list re-sorts, even if it drops below the page.
  // Without an explicit choice nothing is auto-opened for messages: opening a thread marks it read.
  const selected: OpsItem | null = feed.find((i) => i.id === selectedId) ?? (shown[0] && shown[0].kind !== 'message' ? shown[0] : null);
  const needsNow = feed.filter((i) => i.source.type === 'live_call');
  const failed = [...snapshot.failed, ...(callsFailed ? (['calls'] as const) : [])];

  const open = (id: string, focus = false) => {
    setSelectedId(id);
    if (focus) rows.current.get(id)?.focus();
    // On narrow screens the details sit below the list: bring them into view.
    else if (window.matchMedia?.('(max-width: 1023px)').matches) window.requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'start' }));
  };

  // Pin whatever is on screen, so a newly arrived item never swaps the panel under someone's hands.
  const autoId = selected?.id ?? null;
  useEffect(() => {
    if (view === 'console' && autoId && autoId !== selectedId) setSelectedId(autoId);
  }, [view, autoId, selectedId]);

  useEffect(() => {
    if (view !== 'console') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]') || document.querySelector('[aria-modal="true"]')) return;
      const key = e.key.toLowerCase();
      // "g then j" is a global navigation shortcut: do not also move the selection.
      if (key === 'g') lastG.current = Date.now();
      if (Date.now() - lastG.current < 1200) return;
      if (key === 'j' || key === 'k') {
        const id = moveSelection(shown, selected?.id ?? null, key === 'j' ? 1 : -1);
        if (id) open(id, true);
        e.preventDefault();
      } else if (key === 'n') {
        if (shown[0]) open(shown[0].id, true);
        e.preventDefault();
      } else if (key === 'enter' && selected?.source.type === 'live_call') {
        // A focused control keeps its own Enter behaviour; queue rows select first.
        if (target.closest('a, button:not([data-ops-row]), summary')) return;
        if (target.dataset.opsRow && target.dataset.opsRow !== selected.id) return;
        setTakeOverRequest((n) => n + 1);
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const nameOf = (item: OpsItem) => item.name || item.phone || t('unknownCaller');
  const topicOf = (item: OpsItem): string => {
    const s = item.source;
    if (s.type === 'live_call') return s.call.intent ? LIVE_INTENT_LABELS[s.call.intent] : (s.call.last_line_preview ?? '');
    if (s.type === 'queue') return t(`reason.${s.item.reason}`);
    if (s.type === 'message') return t(`channel.${s.message.conversation.channel}`);
    if (s.type === 'triage') return s.triage.reason ?? '';
    return formatMessageTime(s.voicemail.receivedAt);
  };

  return (
    <DashboardLayout activeLabel="Live Ops">
      <PageHeader
        title={t('title')}
        context={t('context')}
        controls={
          <>
            <Segmented label={t('views')} value={view} onChange={(v) => go(v)} options={VIEWS.map((v) => ({ value: v, label: t(`view.${v}`) }))} />
            <Button type="button" size="sm" variant="secondary" onClick={reload}>
              <RefreshCw size={14} aria-hidden="true" />
              {t('refresh')}
            </Button>
          </>
        }
      />

      {offline && <p role="status" className="mb-3 rounded-inset border border-warning/30 bg-warning-subtle px-4 py-2.5 text-sm text-warning">{t('reconnecting')}</p>}
      {failed.length > 0 && <p role="alert" className="mb-3 rounded-inset border border-danger/30 bg-danger-subtle px-4 py-2.5 text-sm text-danger">{t('loadFailed', { list: failed.map((f) => t(`source.${f}`)).join(', ') })}</p>}

      {loading ? (
        <SkeletonCardList count={4} rows={2} />
      ) : view === 'inbox' ? (
        <CustomerInbox conversations={snapshot.conversations} messages={snapshot.messages} onChanged={reload} />
      ) : view === 'wall' ? (
        canSeeCalls ? (
          <CallWall
            calls={active}
            lateCount={feed.filter((i) => (i.dueInMinutes ?? 0) < 0).length}
            nowMs={nowMs}
            offline={offline}
            tv={tv}
            onToggleTv={() => go('wall', !tv)}
            onOpen={(callId) => {
              setSelectedId(`live:${callId}`);
              const call = active.find((c) => c.id === callId);
              // Only calls that need a person are in the queue; others open on the Live Calls page.
              if (call && (call.is_emergency || call.wants_human || call.human_transfer_requested)) go('console');
              else navigate('/dashboard/live-calls');
            }}
          />
        ) : (
          <p className={`${panelClass} text-sm text-text-secondary`}>{t('wall.noAccess')}</p>
        )
      ) : (
        <>
          <section aria-label={t('band.title')} className={`${panelClass} mb-3 !py-2.5`}>
            <h2 className="text-xs font-medium text-text-secondary">{t('band.title')}</h2>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {needsNow.length === 0 && <span className="text-sm text-text-secondary">{t('band.none')}</span>}
              {needsNow.map((item) => item.source.type === 'live_call' && (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => open(item.id)}
                  className={`focus-ring inline-flex min-h-10 items-center gap-2 rounded-control border px-3 text-sm font-semibold [@media(pointer:coarse)]:min-h-11 ${item.kind === 'emergency' ? 'border-danger bg-danger-subtle text-danger' : 'border-border text-text-primary hover:bg-bg-tertiary'}`}
                >
                  <VoiceOrb state={orbStateFor(item.source.call, offline)} size={24} />
                  <span>{nameOf(item)}</span>
                  <span className="font-mono tabular-nums">{formatElapsed(nowMs - Date.parse(item.since))}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t('filter.label')}
              value={filter}
              onChange={(v) => {
                setFilter(v);
                setLimit(PAGE);
              }}
              options={(['all', 'live', 'callback', 'message', 'voicemail'] as const).map((v) => ({ value: v, label: t(`filter.${v}`) }))}
            />
            <div className="flex items-center gap-3">
              <span role="status" className="text-xs text-text-secondary">{t('showing', { shown: shown.length, total: filtered.length })}</span>
              <Button type="button" size="sm" disabled={shown.length === 0} onClick={() => shown[0] && open(shown[0].id, true)}>
                {t('takeNext')} <kbd className="rounded-chip border border-current px-1.5 font-mono text-xs">N</kbd>
              </Button>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0">
              {shown.length === 0 ? (
                <EmptyState icon={Inbox} title={t('empty.title')} description={t('empty.body')} />
              ) : (
                <ul aria-label={t('queueLabel')} className="overflow-hidden rounded-surface border border-border bg-bg-secondary">
                  {shown.map((item) => (
                    <li key={item.id} className="border-b border-border last:border-b-0">
                      <button
                        type="button"
                        ref={(el) => {
                          if (el) rows.current.set(item.id, el);
                          else rows.current.delete(item.id);
                        }}
                        data-ops-row={item.id}
                        aria-current={selected?.id === item.id}
                        onClick={() => open(item.id)}
                        className={`focus-ring grid min-h-14 w-full border-s-4 grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 text-start md:grid-cols-[7.5rem_minmax(0,1.2fr)_minmax(0,1.6fr)_7.5rem] ${selected?.id === item.id ? 'border-s-cta bg-cta/10' : 'border-s-transparent hover:bg-bg-tertiary'}`}
                      >
                        <span><KindChip kind={item.kind} /></span>
                        <span className="truncate text-sm font-semibold text-text-primary">{nameOf(item)}</span>
                        <span className="hidden items-center gap-2 truncate text-sm text-text-secondary md:flex">
                          <bdi className="truncate">{topicOf(item)}</bdi>
                          {item.warm && <Chip tone="accent">{t('warm')}</Chip>}
                        </span>
                        <span className="justify-self-end text-sm"><DueChip minutes={item.dueInMinutes} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {filtered.length > limit && <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={() => setLimit((n) => n + PAGE)}>{t('showMore')}</Button>}
              <p className="mt-2 text-xs text-text-secondary [@media(pointer:coarse)]:hidden">{t('keys')}</p>
            </div>
            <div ref={details} className="min-w-0 scroll-mt-4 self-stretch">
              <PeekPanel item={selected} nowMs={nowMs} offline={offline} businessName={snapshot.businessName} takeOverRequest={takeOverRequest} onChanged={reload} />
            </div>
          </div>
        </>
      )}
    </DashboardLayout>
  );
}
