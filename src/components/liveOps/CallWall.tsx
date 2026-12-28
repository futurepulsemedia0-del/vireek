import { PhoneIncoming } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/Button';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { LIVE_INTENT_LABELS, formatElapsed, type LiveCallRow } from '@/lib/liveCalls';
import { maskPhone, wallName } from '@/lib/liveOps';
import { VoiceOrb, orbStateFor } from './VoiceOrb';
import { Chip, panelClass } from './shared';

interface CallWallProps {
  calls: LiveCallRow[];
  lateCount: number;
  nowMs: number;
  offline: boolean;
  tv: boolean;
  onToggleTv: () => void;
  onOpen: (callId: string) => void;
}

/** Tile board of calls in progress. TV mode is read-only and never shows numbers or transcripts. */
export function CallWall({ calls, lateCount, nowMs, offline, tv, onToggleTv, onOpen }: CallWallProps) {
  const { t } = useLiveOpsT();
  const needs = calls.filter((c) => c.wants_human || c.human_transfer_requested).length;
  const emergencies = calls.filter((c) => c.is_emergency).length;
  const stats: Array<[string, number]> = [
    [t('wall.live'), calls.length],
    [t('wall.needs'), needs],
    [t('wall.emergencies'), emergencies],
    [t('wall.late'), lateCount],
  ];
  const ordered = [...calls].sort(
    (a, b) =>
      Number(b.is_emergency) - Number(a.is_emergency) ||
      Number(b.wants_human || b.human_transfer_requested) - Number(a.wants_human || a.human_transfer_requested) ||
      Date.parse(a.started_at) - Date.parse(b.started_at),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text-secondary">{tv ? t('wall.note') : ''}</p>
        <Button type="button" size="sm" variant="secondary" aria-pressed={tv} onClick={onToggleTv}>
          {t(tv ? 'wall.exit' : 'wall.enter')}
        </Button>
      </div>

      <dl className={`${panelClass} grid grid-cols-2 gap-4 sm:grid-cols-4`}>
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-text-secondary">{label}</dt>
            <dd className={`font-display font-semibold tabular-nums text-text-primary ${tv ? '!text-6xl' : '!text-3xl'}`}>{value}</dd>
          </div>
        ))}
      </dl>

      {ordered.length === 0 ? (
        <EmptyState icon={PhoneIncoming} title={t('wall.none')} description={t('wall.noneBody')} />
      ) : (
        <ul aria-label={t('wall.label')} className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
          {ordered.map((call) => {
            const name = tv ? wallName(call.caller_name) : call.caller_name || call.caller_phone;
            const phone = tv ? maskPhone(call.caller_phone) : call.caller_phone;
            const body = (
              <>
                <span className="flex items-center gap-2.5">
                  <VoiceOrb state={orbStateFor(call, offline)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <strong className="truncate text-sm text-text-primary">{name || t('unknownCaller')}</strong>
                    <span dir="ltr" className="truncate text-start font-mono text-xs text-text-secondary">{phone}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-text-secondary">{formatElapsed(nowMs - Date.parse(call.started_at))}</span>
                </span>
                {call.intent && <span className="text-sm font-semibold text-text-primary">{LIVE_INTENT_LABELS[call.intent]}</span>}
                {!tv && call.last_line_preview && (
                  <span className="line-clamp-2 text-sm text-text-secondary">
                    <b className="text-text-primary">{t(`speaker.${call.last_line_role ?? 'caller'}`)}: </b>
                    <bdi>{call.last_line_preview}</bdi>
                  </span>
                )}
                <span>
                  {call.is_emergency ? <Chip tone="danger">{t('kind.emergency')}</Chip> : call.wants_human || call.human_transfer_requested ? <Chip tone="warning">{t('wall.needs')}</Chip> : <Chip tone="accent">{t('kind.live')}</Chip>}
                </span>
              </>
            );
            const look = `flex h-full w-full flex-col gap-2 rounded-surface border p-3 text-start shadow-card ${call.is_emergency ? 'border-2 border-danger bg-danger-subtle' : 'border-border bg-bg-secondary'}`;
            return (
              <li key={call.id} className={call.is_emergency ? 'col-span-full' : ''}>
                {tv ? <div className={look}>{body}</div> : <button type="button" onClick={() => onOpen(call.id)} className={`focus-ring hover:border-cta ${look}`}>{body}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
