/**
 * Missed-Call Text-Back — client library.
 *
 * Reads/writes the per-tenant settings created in
 * supabase/migrations/20290404000000_missed_call_text_back.sql. Writes go through the audited
 * save_text_back_settings() RPC (the table has no direct INSERT/UPDATE policy). Defaults, limits and
 * normalisation come from the SAME module the executor uses, so UI and server cannot drift.
 */

import { supabase } from '@/lib/supabase';
import {
  DEFAULT_SETTINGS,
  LIMITS,
  TEXT_BACK_LOCALES,
  normalizeSettings,
  type TextBackLocale,
  type TextBackSettings,
} from '../../supabase/functions/_shared/textback/policy';

export type { TextBackLocale, TextBackSettings };
export { DEFAULT_SETTINGS as TEXT_BACK_DEFAULTS, LIMITS as TEXT_BACK_LIMITS, TEXT_BACK_LOCALES };

export type TextBackFieldError = 'cooldown' | 'maxAge' | 'body';

/** Mirrors the table CHECK constraints so the form can explain a problem before the database rejects it. */
export function validateTextBackSettings(s: TextBackSettings): TextBackFieldError[] {
  const errors: TextBackFieldError[] = [];
  if (!Number.isInteger(s.cooldownMinutes) || s.cooldownMinutes < LIMITS.cooldownMinutes.min || s.cooldownMinutes > LIMITS.cooldownMinutes.max) errors.push('cooldown');
  if (!Number.isInteger(s.maxAgeMinutes) || s.maxAgeMinutes < LIMITS.maxAgeMinutes.min || s.maxAgeMinutes > LIMITS.maxAgeMinutes.max) errors.push('maxAge');
  if (s.body !== null && (s.body.trim().length === 0 || s.body.length > LIMITS.bodyMaxChars)) errors.push('body');
  return errors;
}

/** snake_case payload for save_text_back_settings(). `body: null` clears the custom message. */
export function toRpcPayload(s: TextBackSettings): Record<string, unknown> {
  return {
    enabled: s.enabled,
    cooldown_minutes: s.cooldownMinutes,
    max_age_minutes: s.maxAgeMinutes,
    include_voicemail: s.includeVoicemail,
    include_booking_link: s.includeBookingLink,
    append_opt_out: s.appendOptOut,
    callback_enabled: s.callbackEnabled,
    locale: s.locale,
    body: s.body ?? '',
  };
}

export async function fetchTextBackSettings(): Promise<TextBackSettings> {
  const { data, error } = await supabase.from('text_back_settings').select('*').maybeSingle();
  if (error) throw error;
  return normalizeSettings(data as Record<string, unknown> | null);
}

export async function saveTextBackSettings(s: TextBackSettings): Promise<TextBackSettings> {
  const problems = validateTextBackSettings(s);
  if (problems.length > 0) throw new Error(`invalid_settings:${problems.join(',')}`);
  const { data, error } = await supabase.rpc('save_text_back_settings', { p_settings: toRpcPayload(s) });
  if (error) throw error;
  return normalizeSettings(data as Record<string, unknown> | null);
}

/** Outcome counts of the last N days, e.g. { sent: 12, deferred: 1, suppressed: 3 }. RLS limits it to the caller's account. */
export async function fetchTextBackStats(days = 30): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('text_back_stats', { p_days: days });
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries((data ?? {}) as Record<string, unknown>)) if (typeof v === 'number') out[k] = v;
  return out;
}
