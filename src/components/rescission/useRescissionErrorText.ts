import { useCallback } from 'react';
import { useRescissionT } from '@/i18n/rescissionNamespace';
import { RescissionError } from '@/lib/rescission';

/** Maps any thrown value to a translated, user-safe message (never leaks raw database text). */
export function useRescissionErrorText() {
  const { t } = useRescissionT();
  return useCallback((e: unknown) => (e instanceof RescissionError ? t(e.code) : t('errors.generic')), [t]);
}
