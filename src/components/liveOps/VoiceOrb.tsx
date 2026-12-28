import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import type { LiveCallRow } from '@/lib/liveCalls';
import './liveOps.css';

export type OrbState = 'idle' | 'listening' | 'speaking' | 'handoff' | 'emergency' | 'offline';

export function orbStateFor(call: LiveCallRow, offline = false): OrbState {
  if (call.is_emergency) return 'emergency';
  if (offline) return 'offline';
  if (call.wants_human || call.human_transfer_requested) return 'handoff';
  if (call.last_line_role === 'assistant') return 'speaking';
  if (call.last_line_role === 'caller') return 'listening';
  return 'idle';
}

const HEIGHTS: Record<OrbState, number[]> = {
  idle: [0.15, 0.25, 0.35, 0.4, 0.35, 0.25, 0.15],
  listening: [0.5, 0.6, 0.4, 0.2, 0.4, 0.6, 0.5],
  speaking: [0.25, 0.45, 0.65, 0.85, 0.65, 0.45, 0.25],
  handoff: [0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.15],
  emergency: [0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7],
  offline: [0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06],
};

export function VoiceOrb({ state, size = 40 }: { state: OrbState; size?: number }) {
  const { t } = useLiveOpsT();
  const small = size <= 24;
  const indexes = small ? [1, 3, 5] : [0, 1, 2, 3, 4, 5, 6];
  const width = small ? 4 : 2.4;
  const gap = small ? 3 : 2.2;
  const start = 20 - (indexes.length * width + (indexes.length - 1) * gap) / 2;
  const emergency = state === 'emergency';

  return (
    <svg className="lo-orb shrink-0" data-state={state} width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={t('orb', { state: t(`state.${state}`) })}>
      {!small && (
        <circle className={`lo-ring ${emergency ? 'fill-danger-subtle stroke-danger' : 'fill-bg-tertiary stroke-border'}`} cx="20" cy="20" r={emergency ? 18 : 19} strokeWidth={emergency ? 3 : 1} />
      )}
      {indexes.map((index, n) => {
        const height = Math.max(2, HEIGHTS[state][index] * 26);
        const middle = small ? n === 1 : index === 3;
        const fill = emergency ? 'fill-danger' : state === 'offline' ? 'fill-text-muted' : middle ? 'fill-accent' : 'fill-cta';
        return <rect key={index} className={`lo-bar ${fill}`} x={start + n * (width + gap)} y={20 - height / 2} width={width} height={height} rx={width / 2} />;
      })}
      {state === 'offline' && <line x1="8" y1="32" x2="32" y2="8" className="stroke-text-muted" strokeWidth="2" />}
    </svg>
  );
}
