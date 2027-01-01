import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { PANEL_CLASS } from './shared';
import type { LoadState } from './useLoad';

export function Panel<T>({ title, state, onRetry, children }: { title: string; state: LoadState<T>; onRetry: () => void; children: (data: T) => ReactNode }) {
  const { t } = usePhoneFlagshipT();
  return (
    <section aria-label={title} aria-busy={state.status === 'loading'} className={`${PANEL_CLASS} mb-4`}>
      <h2 className="mb-2 font-display text-lg text-text-primary">{title}</h2>
      {state.status === 'loading' && <p role="status" className="text-sm text-text-secondary">{t('state.loading')}</p>}
      {state.status === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-text-primary">
          {t('state.error')}
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>{t('state.retry')}</Button>
        </div>
      )}
      {state.status === 'ready' && children(state.data)}
    </section>
  );
}

const TONE = {
  ok: 'bg-success-subtle text-success',
  warn: 'bg-warning-subtle text-warning',
  bad: 'bg-danger/10 text-danger',
  none: 'bg-bg-tertiary text-text-secondary',
} as const;
export type Tone = keyof typeof TONE;

/** The leading shape repeats the meaning, so colour is never the only signal. */
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  const mark = { ok: '●', warn: '▲', bad: '■', none: '◆' }[tone];
  return (
    <span className={`inline-block rounded-chip px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>
      <span aria-hidden="true">{mark} </span>
      {children}
    </span>
  );
}
