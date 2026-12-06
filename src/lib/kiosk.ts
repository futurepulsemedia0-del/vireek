// src/lib/kiosk.ts
//
// Pure, I/O-free logic for /kiosk (shared-tablet technician check-in). Everything security-relevant is enforced
// server-side (supabase/migrations/20290312000101_kiosk_mode.sql); this file only mirrors the rules the UI needs
// so people get instant feedback, and keeps the page component small and testable.

export const KIOSK_TOKEN_RE = /^[0-9a-f]{64}$/;
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;
export const MIN_IDLE_LOCK_SECONDS = 15;
export const MAX_IDLE_LOCK_SECONDS = 600;
export const DEFAULT_IDLE_LOCK_SECONDS = 60;
export const MIN_SESSION_MAX_SECONDS = 60;
export const MAX_SESSION_MAX_SECONDS = 1800;
export const DEFAULT_SESSION_MAX_SECONDS = 300;
export const DEVICE_STORAGE_KEY = 'vireek.kiosk.device.v1';

export type KioskActionType = 'clock_in' | 'clock_out' | 'break_start' | 'break_end' | 'start_job' | 'clear_job';

export interface KioskJob {
  id: string;
  customer: string;
  service: string;
  scheduledAt: string | null;
  status: string;
}

export interface KioskShift {
  open: boolean;
  clockInAt: string | null;
  onBreak: boolean;
  breakStartedAt: string | null;
  currentJobId: string | null;
}

export interface KioskState {
  person: { id: string; name: string };
  shift: KioskShift;
  jobs: KioskJob[];
  serverNow: string;
}

export interface KioskPerson {
  id: string;
  label: string;
}

export interface KioskRoster {
  name: string;
  idleLockSeconds: number;
  people: KioskPerson[];
}

// ------------------------------------------------------------------ parsing helpers

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export function isValidKioskToken(token: unknown): token is string {
  return typeof token === 'string' && KIOSK_TOKEN_RE.test(token);
}

export function clampIdleLock(seconds: unknown): number {
  const n = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.round(seconds) : DEFAULT_IDLE_LOCK_SECONDS;
  return Math.min(MAX_IDLE_LOCK_SECONDS, Math.max(MIN_IDLE_LOCK_SECONDS, n));
}

export function parseKioskState(raw: unknown): KioskState | null {
  if (!isRecord(raw) || !isRecord(raw.person) || !isRecord(raw.shift)) return null;
  const id = str(raw.person.id, 64);
  if (!id) return null;
  const jobs: KioskJob[] = Array.isArray(raw.jobs)
    ? raw.jobs.filter(isRecord).map((j) => ({
        id: str(j.id, 64),
        customer: str(j.customer, 80),
        service: str(j.service, 80),
        scheduledAt: strOrNull(j.scheduledAt),
        status: str(j.status, 40),
      })).filter((j) => j.id)
    : [];
  return {
    person: { id, name: str(raw.person.name, 120) },
    shift: {
      open: raw.shift.open === true,
      clockInAt: strOrNull(raw.shift.clockInAt),
      onBreak: raw.shift.onBreak === true,
      breakStartedAt: strOrNull(raw.shift.breakStartedAt),
      currentJobId: strOrNull(raw.shift.currentJobId),
    },
    jobs,
    serverNow: str(raw.serverNow, 40),
  };
}

export function parseKioskRoster(raw: unknown): KioskRoster | null {
  if (!isRecord(raw)) return null;
  const people = Array.isArray(raw.people)
    ? raw.people.filter(isRecord).map((p) => ({ id: str(p.id, 64), label: str(p.label, 80) })).filter((p) => p.id && p.label)
    : [];
  return { name: str(raw.name, 60), idleLockSeconds: clampIdleLock(raw.idleLockSeconds), people };
}

// ------------------------------------------------------------------ pairing code + PIN

const CODE_ALPHABET = /^[A-HJ-NP-Z2-9]{8}$/;

/** Accepts "abcd-2345", " ABCD 2345 " etc. Returns the 8 canonical characters or null. */
export function normalizePairingCode(input: string): string | null {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CODE_ALPHABET.test(cleaned) ? cleaned : null;
}

export function formatPairingCode(code: string): string {
  const c = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : code;
}

export type PinProblem = 'format' | 'repeated' | 'sequence';

/** Mirrors public._kiosk_pin_is_acceptable. The server remains the authority. */
export function pinProblem(pin: string): PinProblem | null {
  if (!/^[0-9]{4,8}$/.test(pin)) return 'format';
  if (/^(\d)\1+$/.test(pin)) return 'repeated';
  const d = [...pin].map(Number);
  const asc = d.every((x, i) => i === 0 || x === (d[i - 1] + 1) % 10);
  const desc = d.every((x, i) => i === 0 || x === (d[i - 1] + 9) % 10);
  return asc || desc ? 'sequence' : null;
}

/** Appends one digit if there is room; ignores everything that is not a single digit. */
export function appendPinDigit(current: string, key: string): string {
  return /^[0-9]$/.test(key) && current.length < PIN_MAX_LENGTH ? current + key : current;
}

export const removeLastPinDigit = (current: string): string => current.slice(0, -1);
export const canSubmitPin = (pin: string): boolean => pin.length >= PIN_MIN_LENGTH && pin.length <= PIN_MAX_LENGTH;

// ------------------------------------------------------------------ idle lock

export interface IdleClock {
  lastActivityMs: number;
  idleSeconds: number;
}

export function msUntilLock(clock: IdleClock, nowMs: number): number {
  return Math.max(0, clock.lastActivityMs + clampIdleLock(clock.idleSeconds) * 1000 - nowMs);
}

export const shouldLock = (clock: IdleClock, nowMs: number): boolean => msUntilLock(clock, nowMs) === 0;

/** A warning appears for the last N seconds so the person can keep the screen alive. */
export const LOCK_WARNING_SECONDS = 10;
export function lockWarningSeconds(clock: IdleClock, nowMs: number): number | null {
  const left = msUntilLock(clock, nowMs);
  return left > 0 && left <= LOCK_WARNING_SECONDS * 1000 ? Math.ceil(left / 1000) : null;
}

// ------------------------------------------------------------------ what the person can do

export interface KioskAvailability {
  clockIn: boolean;
  clockOut: boolean;
  breakStart: boolean;
  breakEnd: boolean;
  startJob: boolean;
  clearJob: boolean;
}

export function availability(state: KioskState): KioskAvailability {
  const { open, onBreak, currentJobId } = state.shift;
  return {
    clockIn: !open,
    clockOut: open,
    breakStart: open && !onBreak,
    breakEnd: open && onBreak,
    startJob: open && !onBreak,
    clearJob: open && !onBreak && currentJobId !== null,
  };
}

// ------------------------------------------------------------------ errors

export type KioskMessageKey =
  | 'errors.invalidCredentials' | 'errors.locked' | 'errors.deviceLocked' | 'errors.invalidDevice' | 'errors.sessionEnded'
  | 'errors.invalidCode' | 'errors.throttled' | 'errors.alreadyClockedIn' | 'errors.notClockedIn' | 'errors.onBreak'
  | 'errors.notOnBreak' | 'errors.invalidJob' | 'errors.sameJob' | 'errors.retry' | 'errors.generic';

const CODE_TO_KEY: Record<string, KioskMessageKey> = {
  invalid_credentials: 'errors.invalidCredentials',
  locked: 'errors.locked',
  device_locked: 'errors.deviceLocked',
  invalid_device: 'errors.invalidDevice',
  session_ended: 'errors.sessionEnded',
  invalid_code: 'errors.invalidCode',
  throttled: 'errors.throttled',
  tc_already_clocked_in: 'errors.alreadyClockedIn',
  tc_overlaps_previous_shift: 'errors.alreadyClockedIn',
  tc_no_open_shift: 'errors.notClockedIn',
  tc_already_on_break: 'errors.onBreak',
  tc_not_on_break: 'errors.notOnBreak',
  tc_invalid_job: 'errors.invalidJob',
  tc_same_job: 'errors.sameJob',
  tc_retry: 'errors.retry',
};

export function messageKeyForCode(code: string | null | undefined): KioskMessageKey {
  return (code && CODE_TO_KEY[code]) || 'errors.generic';
}

/** "4 min 10 s" style duration for lockout messages. English-free: returns numbers for the translator. */
export function splitRetry(seconds: number): { minutes: number; seconds: number } {
  const s = Math.max(0, Math.ceil(seconds));
  return { minutes: Math.floor(s / 60), seconds: s % 60 };
}

// ------------------------------------------------------------------ request ids

/** One id per user action, reused on retry so a double tap can never clock twice. */
export function newRequestId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ------------------------------------------------------------------ device token storage

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function loadDeviceToken(storage: StorageLike | null): string | null {
  try {
    const v = storage?.getItem(DEVICE_STORAGE_KEY) ?? null;
    return isValidKioskToken(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveDeviceToken(storage: StorageLike | null, token: string): boolean {
  if (!storage || !isValidKioskToken(token)) return false;
  try {
    storage.setItem(DEVICE_STORAGE_KEY, token);
    return true;
  } catch {
    return false;
  }
}

export function clearDeviceToken(storage: StorageLike | null): void {
  try {
    storage?.removeItem(DEVICE_STORAGE_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

/** Routes the kiosk must never expose or link to. The page renders no navigation at all; this guards future edits. */
export const KIOSK_PATH = '/kiosk';
