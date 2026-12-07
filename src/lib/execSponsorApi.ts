/**
 * Executive sponsor — data access. Thin wrappers over the staff-only RPCs in
 * supabase/migrations/20290315000000_exec_sponsor.sql. Authorization is enforced by the database.
 */

import { supabase } from '@/lib/supabase';
import { parseExecSponsor, parseExecSponsors, type ExecSponsor } from '@/lib/execSponsor';

export type SponsorListResult = { ok: true; sponsors: ExecSponsor[] } | { ok: false };
export type SponsorGetResult = { ok: true; sponsor: ExecSponsor | null } | { ok: false };

/** Never throws; the UI shows a retry state on { ok: false }. */
export async function listExecSponsors(): Promise<SponsorListResult> {
  try {
    const { data, error } = await supabase.rpc('staff_list_exec_sponsors');
    if (error || (data as { ok?: boolean } | null)?.ok !== true) return { ok: false };
    return { ok: true, sponsors: parseExecSponsors(data) };
  } catch {
    return { ok: false };
  }
}

export async function getExecSponsor(accountId: string): Promise<SponsorGetResult> {
  try {
    const { data, error } = await supabase.rpc('staff_get_exec_sponsor', { p_account: accountId });
    if (error || (data as { ok?: boolean } | null)?.ok !== true) return { ok: false };
    const raw = (data as { sponsor?: unknown }).sponsor;
    return { ok: true, sponsor: raw ? parseExecSponsor(raw) : null };
  } catch {
    return { ok: false };
  }
}

async function write(fn: string, args: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return (data as { ok?: boolean } | null)?.ok === true;
}

/** The write helpers throw on transport/permission errors so the UI can show an error; they return false for a refused request. */
export const setExecSponsor = (accountId: string, name: string, role: string) =>
  write('staff_set_exec_sponsor', { p_account: accountId, p_name: name, p_role: role });
export const clearExecSponsor = (accountId: string) => write('staff_clear_exec_sponsor', { p_account: accountId });
export const logExecTouch = (accountId: string, note: string | null) =>
  write('staff_log_exec_touch', { p_account: accountId, p_note: note });
