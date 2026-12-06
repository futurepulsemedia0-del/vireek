// src/lib/kioskApi.ts
//
// Supabase access for /kiosk.
//  - Runtime (token-gated, callable without a login): pair, roster, unlock, state, act, lock.
//  - Management (owner only, enforced by the RPCs): devices, PINs.
// The PIN is only ever passed straight to kiosk_unlock / set_kiosk_pin. It is never logged or stored.

import { supabase } from '@/lib/supabase';
import {
  clampIdleLock,
  parseKioskRoster,
  parseKioskState,
  type KioskActionType,
  type KioskRoster,
  type KioskState,
} from '@/lib/kiosk';

export class KioskError extends Error {
  constructor(
    message: string,
    public readonly kind: 'network' | 'permission' | 'limit' | 'invalid' | 'notfound' | 'unknown' = 'unknown',
  ) {
    super(message);
    this.name = 'KioskError';
  }
}

function mapError(error: { message?: string; code?: string }): KioskError {
  const msg = error.message ?? '';
  if (error.code === '42501') return new KioskError('Only the account owner can manage kiosks.', 'permission');
  if (error.code === '54000') return new KioskError('Too many active kiosks. Revoke one first.', 'limit');
  if (error.code === 'P0002') return new KioskError('That person is not available for kiosk use. They need an active payroll employee record.', 'notfound');
  if (error.code === '22023') return new KioskError('That PIN is not allowed. Use 4 to 8 digits and avoid obvious patterns like 1234 or 1111.', 'invalid');
  if (error.code === '23514') return new KioskError('Those settings are not valid.', 'invalid');
  if (/fetch|network|failed to fetch|load failed/i.test(msg)) return new KioskError('Network problem. Check the connection and try again.', 'network');
  return new KioskError('Something went wrong. Please try again.', 'unknown');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ------------------------------------------------------------------ runtime

export type PairResult =
  | { ok: true; token: string; name: string; idleLockSeconds: number }
  | { ok: false; code: 'invalid_code' | 'throttled' | 'unknown' };

export async function pairDevice(code: string): Promise<PairResult> {
  const { data, error } = await supabase.rpc('kiosk_pair', { p_code: code });
  if (error) throw mapError(error);
  if (!isRecord(data)) return { ok: false, code: 'unknown' };
  if (data.ok === true && typeof data.token === 'string') {
    return { ok: true, token: data.token, name: String(data.name ?? ''), idleLockSeconds: clampIdleLock(data.idleLockSeconds) };
  }
  return { ok: false, code: data.code === 'throttled' ? 'throttled' : data.code === 'invalid_code' ? 'invalid_code' : 'unknown' };
}

/** null = this device token is unknown or revoked (the two are indistinguishable by design). */
export async function fetchRoster(token: string): Promise<KioskRoster | null> {
  const { data, error } = await supabase.rpc('kiosk_roster', { p_token: token });
  if (error) throw mapError(error);
  if (data === null || data === undefined) return null;
  const parsed = parseKioskRoster(data);
  if (!parsed) throw new KioskError('The server returned an unexpected response.', 'unknown');
  return parsed;
}

export type UnlockResult =
  | { ok: true; session: string; idleLockSeconds: number; sessionMaxSeconds: number; state: KioskState }
  | { ok: false; code: string; retryAfterSeconds: number | null };

export async function unlockKiosk(token: string, teamMemberId: string, pin: string): Promise<UnlockResult> {
  const { data, error } = await supabase.rpc('kiosk_unlock', { p_token: token, p_team_member_id: teamMemberId, p_pin: pin });
  if (error) throw mapError(error);
  if (!isRecord(data)) return { ok: false, code: 'unknown', retryAfterSeconds: null };
  if (data.ok === true && typeof data.session === 'string') {
    const state = parseKioskState(data.state);
    if (state) {
      return {
        ok: true,
        session: data.session,
        idleLockSeconds: clampIdleLock(data.idleLockSeconds),
        sessionMaxSeconds: typeof data.sessionMaxSeconds === 'number' ? data.sessionMaxSeconds : 300,
        state,
      };
    }
  }
  const retry = typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds) ? data.retryAfterSeconds : null;
  return { ok: false, code: typeof data.code === 'string' ? data.code : 'unknown', retryAfterSeconds: retry };
}

/** null = the session is over (idle, expired, revoked, person deactivated). */
export async function fetchKioskState(token: string, session: string): Promise<KioskState | null> {
  const { data, error } = await supabase.rpc('kiosk_state', { p_token: token, p_session: session });
  if (error) throw mapError(error);
  return data === null || data === undefined ? null : parseKioskState(data);
}

export type ActResult = { ok: boolean; code: string | null; duplicate: boolean; state: KioskState | null };

export async function performKioskAction(
  token: string,
  session: string,
  action: KioskActionType,
  jobId: string | null,
  requestId: string,
): Promise<ActResult> {
  const { data, error } = await supabase.rpc('kiosk_act', {
    p_token: token,
    p_session: session,
    p_action: action,
    p_job_id: jobId,
    p_request_id: requestId,
  });
  if (error) throw mapError(error);
  if (!isRecord(data)) return { ok: false, code: 'unknown', duplicate: false, state: null };
  return {
    ok: data.ok === true,
    code: typeof data.code === 'string' ? data.code : null,
    duplicate: data.duplicate === true,
    state: data.state ? parseKioskState(data.state) : null,
  };
}

/** Best effort: the idle timer must lock the screen even if this call fails. */
export async function lockKioskSession(token: string, session: string): Promise<void> {
  try {
    await supabase.rpc('kiosk_lock', { p_token: token, p_session: session });
  } catch {
    /* the server-side idle limit still ends the session */
  }
}

// ------------------------------------------------------------------ management (owner)

export interface KioskDeviceRow {
  id: string;
  name: string;
  idleLockSeconds: number;
  sessionMaxSeconds: number;
  pairedAt: string | null;
  lastSeenAt: string | null;
  pairingExpiresAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
}

export interface KioskPersonRow {
  teamMemberId: string;
  name: string;
  hasEmployee: boolean;
  hasPin: boolean;
  pinSetAt: string | null;
  lockedUntil: string | null;
}

export interface KioskDeviceInput {
  name: string;
  idleLockSeconds: number;
  sessionMaxSeconds: number;
}

export function validateKioskDeviceInput(input: KioskDeviceInput): string | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 60) return 'Give the tablet a name (up to 60 characters).';
  if (!Number.isInteger(input.idleLockSeconds) || input.idleLockSeconds < 15 || input.idleLockSeconds > 600) return 'Auto-lock must be between 15 and 600 seconds.';
  if (!Number.isInteger(input.sessionMaxSeconds) || input.sessionMaxSeconds < 60 || input.sessionMaxSeconds > 1800) return 'Maximum session must be between 60 and 1800 seconds.';
  if (input.sessionMaxSeconds < input.idleLockSeconds) return 'Maximum session cannot be shorter than the auto-lock time.';
  return null;
}

export async function listKioskDevices(): Promise<KioskDeviceRow[]> {
  const { data, error } = await supabase
    .from('kiosk_devices')
    .select('id, name, idle_lock_seconds, session_max_seconds, paired_at, last_seen_at, pairing_expires_at, locked_until, created_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (error) throw mapError(error);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    idleLockSeconds: clampIdleLock(r.idle_lock_seconds),
    sessionMaxSeconds: Number(r.session_max_seconds) || 300,
    pairedAt: typeof r.paired_at === 'string' ? r.paired_at : null,
    lastSeenAt: typeof r.last_seen_at === 'string' ? r.last_seen_at : null,
    pairingExpiresAt: typeof r.pairing_expires_at === 'string' ? r.pairing_expires_at : null,
    lockedUntil: typeof r.locked_until === 'string' ? r.locked_until : null,
    createdAt: String(r.created_at),
  }));
}

/** The pairing code is returned exactly once and expires in 15 minutes. */
export async function createKioskDevice(input: KioskDeviceInput): Promise<{ id: string; pairingCode: string; expiresAt: string }> {
  const { data, error } = await supabase.rpc('create_kiosk_device', {
    p_name: input.name.trim(),
    p_idle_lock_seconds: input.idleLockSeconds,
    p_session_max_seconds: input.sessionMaxSeconds,
  });
  if (error) throw mapError(error);
  const row = (Array.isArray(data) ? data[0] : data) as { device_id?: string; pairing_code?: string; pairing_expires_at?: string } | undefined;
  if (!row?.device_id || !row.pairing_code) throw new KioskError('The server returned an unexpected response.', 'unknown');
  return { id: row.device_id, pairingCode: row.pairing_code, expiresAt: String(row.pairing_expires_at ?? '') };
}

export async function updateKioskDevice(id: string, input: KioskDeviceInput): Promise<void> {
  const { error } = await supabase.rpc('update_kiosk_device', {
    p_id: id,
    p_name: input.name.trim(),
    p_idle_lock_seconds: input.idleLockSeconds,
    p_session_max_seconds: input.sessionMaxSeconds,
  });
  if (error) throw mapError(error);
}

export async function reissueKioskPairing(id: string): Promise<{ pairingCode: string; expiresAt: string }> {
  const { data, error } = await supabase.rpc('reissue_kiosk_pairing', { p_id: id });
  if (error) throw mapError(error);
  const row = (Array.isArray(data) ? data[0] : data) as { pairing_code?: string; pairing_expires_at?: string } | undefined;
  if (!row?.pairing_code) throw new KioskError('The server returned an unexpected response.', 'unknown');
  return { pairingCode: row.pairing_code, expiresAt: String(row.pairing_expires_at ?? '') };
}

export async function revokeKioskDevice(id: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_kiosk_device', { p_id: id });
  if (error) throw mapError(error);
}

export async function listKioskPeople(): Promise<KioskPersonRow[]> {
  const { data, error } = await supabase.rpc('list_kiosk_people');
  if (error) throw mapError(error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    teamMemberId: String(r.team_member_id),
    name: String(r.display_name ?? ''),
    hasEmployee: r.has_employee === true,
    hasPin: r.has_pin === true,
    pinSetAt: typeof r.pin_set_at === 'string' ? r.pin_set_at : null,
    lockedUntil: typeof r.locked_until === 'string' ? r.locked_until : null,
  }));
}

export async function setKioskPin(teamMemberId: string, pin: string): Promise<void> {
  const { error } = await supabase.rpc('set_kiosk_pin', { p_team_member_id: teamMemberId, p_pin: pin });
  if (error) throw mapError(error);
}

export async function clearKioskPin(teamMemberId: string): Promise<void> {
  const { error } = await supabase.rpc('clear_kiosk_pin', { p_team_member_id: teamMemberId });
  if (error) throw mapError(error);
}
