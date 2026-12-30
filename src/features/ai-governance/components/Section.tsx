import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SectionState } from '../useGovernance';
import { btnPrimary, card, cx, Tag, useDelayed } from '../ui';

export function Section<T>({ s, children }: { s: SectionState<T>; children: (d: T) => ReactNode }) {
  const { t } = useTranslation('aigov');
  const showSkeleton = useDelayed(s.status === 'loading', 150);
  if (s.status === 'error') {
    return (
      <div className={card} role="alert">
        <p className="font-semibold">{t('state.errorTitle')}</p>
        <p className="my-2 text-sm text-[rgb(var(--text-secondary))]">{t('state.errorBody')}</p>
        <button type="button" className={btnPrimary} onClick={s.reload}>{t('state.retry')}</button>
      </div>
    );
  }
  if (s.data === null) {
    return <div className={cx(card, 'h-40', showSkeleton ? 'motion-safe:animate-pulse' : 'invisible')} aria-busy="true" />;
  }
  return (
    <>
      {s.stale && <p className="mb-2"><Tag tone="wait">{t('state.stale')}</Tag></p>}
      {children(s.data)}
    </>
  );
}
