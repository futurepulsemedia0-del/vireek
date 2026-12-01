import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { SidecarApiError } from '@/lib/sidecarApi';

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export const errCode = (e: unknown): string => (e instanceof SidecarApiError ? e.code : 'unknown');

/** One human sentence for any API/stream error code; never shows raw server text. */
export function errText(t: TFunction, e: unknown): string {
  const code = errCode(e);
  return t(`wizard.errors.${code}`, { defaultValue: t('common.error', { code }) });
}

export function fmtMoney(cents: number, language: string): string {
  try {
    return new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(cents / 100);
  } catch {
    return (cents / 100).toFixed(2);
  }
}

export const SELECT_CLASS = 'focus-ring w-full rounded-control border border-border bg-transparent px-3 py-2 text-sm text-text-primary min-h-[40px]';
export const INPUT_CLASS = SELECT_CLASS;
