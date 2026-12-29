import type { ReactNode } from 'react';
import type { CxData } from '@/lib/customerExperienceApi';
import type { SurveyInvitation, SurveyType } from '@/lib/surveys';

export interface Cx {
  t: (key: string, options?: Record<string, unknown>) => string;
  data: CxData;
  now: number;
  userId: string;
  ownerId: string;
  isOwner: boolean;
  invitationById: Map<string, SurveyInvitation>;
  num: (v: number, digits?: number) => string;
  money: (cents: number) => string;
  date: (d: string | Date, options?: Intl.DateTimeFormatOptions) => string;
}

const GLYPH = { ok: '✓', info: '●', warn: '◆', danger: '▲' } as const;

export function Chip({ kind, children }: { kind: keyof typeof GLYPH; children: ReactNode }) {
  return <span className={`cx-chip cx-${kind}`}><span aria-hidden="true">{GLYPH[kind]}</span>{children}</span>;
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="cx-card cx-stack" style={{ alignItems: 'flex-start' }}>
      <h2>{title}</h2>
      {body && <p className="cx-note">{body}</p>}
      {action}
    </div>
  );
}

export function TypePicker({ cx, value, onChange }: { cx: Cx; value: SurveyType; onChange: (v: SurveyType) => void }) {
  return (
    <div className="cx-hz" role="group" aria-label={cx.t('type')}>
      {(['nps', 'csat'] as const).map((v) => (
        <button key={v} type="button" className="cx-btn" aria-pressed={v === value} onClick={() => onChange(v)}>{v.toUpperCase()}</button>
      ))}
    </div>
  );
}
