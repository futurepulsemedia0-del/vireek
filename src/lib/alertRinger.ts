// src/lib/alertRinger.ts — in-app ring for instant alerts (emergency call, missed call, new lead).
// Pure selection/pattern logic + a small controller with injected timers/tone, so it is fully unit tested.
// The browser tone (WebAudio) lives at the bottom and is the only part that touches window.

export const RINGER_TYPES = ['emergency_call', 'missed_call', 'new_lead'] as const;
export type RingerType = (typeof RINGER_TYPES)[number];

export function isRingerType(t: unknown): t is RingerType {
  return typeof t === 'string' && (RINGER_TYPES as readonly string[]).includes(t);
}

/** An unacknowledged alert stays on screen this long; older ones live in the bell only. */
export const ALERT_MAX_AGE_MS = 15 * 60_000;
/** Only a FRESH alert rings: reloading the dashboard must not replay a ring for something minutes old. */
export const RING_MAX_AGE_MS = 2 * 60_000;

export interface AlertLike {
  id: string;
  type: string;
  created_at: string;
  is_read?: boolean;
  acknowledged_at?: unknown;
}

export interface RingPattern {
  cycles: number;
  intervalMs: number;
}

/** Emergency rings every 3 s for up to a minute; a missed call rings twice; a lead chimes once. */
export function patternFor(type: RingerType): RingPattern {
  if (type === 'emergency_call') return { cycles: 20, intervalMs: 3_000 };
  if (type === 'missed_call') return { cycles: 2, intervalMs: 4_000 };
  return { cycles: 1, intervalMs: 0 };
}

const PRIORITY: Record<RingerType, number> = { emergency_call: 0, missed_call: 1, new_lead: 2 };

/** Alerts that still need a person: not acknowledged, not read, fresh enough, not dismissed. Emergency first, then newest. */
export function pendingAlerts<T extends AlertLike>(items: readonly T[], nowMs: number, dismissed: ReadonlySet<string> = new Set()): T[] {
  return items
    .filter((n) => {
      if (!isRingerType(n.type) || dismissed.has(n.id) || n.is_read || n.acknowledged_at) return false;
      const created = Date.parse(n.created_at);
      return Number.isFinite(created) && nowMs - created <= ALERT_MAX_AGE_MS;
    })
    .sort((a, b) => {
      const pa = PRIORITY[a.type as RingerType];
      const pb = PRIORITY[b.type as RingerType];
      return pa !== pb ? pa - pb : Date.parse(b.created_at) - Date.parse(a.created_at);
    });
}

export function shouldRing(n: AlertLike, nowMs: number): boolean {
  const created = Date.parse(n.created_at);
  return Number.isFinite(created) && nowMs - created <= RING_MAX_AGE_MS;
}

/** Only same-origin app paths. Anything else (absolute URL, protocol-relative, backslash tricks) is refused. */
export function safeAppPath(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  if (!url.startsWith('/') || url.startsWith('//') || url.includes('\\')) return null;
  for (let i = 0; i < url.length; i++) if (url.charCodeAt(i) < 0x20) return null; // control characters (CR/LF/NUL...)
  return url;
}

// ------------------------------------------------------------------ controller

export interface RingerDeps {
  /** Plays one ring. Returns false when the browser refused to produce sound (autoplay policy). */
  playTone: (type: RingerType) => boolean;
  vibrate?: (pattern: number[]) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  onBlockedChange?: (blocked: boolean) => void;
}

export interface Ringer {
  /** Makes the set of ringing alerts equal to `desired` (starts new ones, stops the rest). Finished/silenced ones never restart. */
  sync(desired: ReadonlyArray<{ id: string; type: RingerType }>): void;
  /** Stops the ring for one alert for good (silence). */
  silence(id: string): void;
  stopAll(): void;
  /** Call after a user gesture unlocked audio: re-rings alerts that were blocked. */
  resume(): void;
  isBlocked(): boolean;
}

interface Active {
  type: RingerType;
  left: number;
  timer: unknown;
}

export function createRinger(deps: RingerDeps): Ringer {
  const setT = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = deps.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const active = new Map<string, Active>();
  const finished = new Set<string>();
  let blocked = false;

  const setBlocked = (b: boolean) => {
    if (b !== blocked) {
      blocked = b;
      deps.onBlockedChange?.(b);
    }
  };

  const ring = (id: string) => {
    const a = active.get(id);
    if (!a) return;
    const ok = deps.playTone(a.type);
    setBlocked(!ok);
    if (ok && a.type === 'emergency_call') deps.vibrate?.([400, 200, 400, 200, 400]);
    a.left -= 1;
    if (a.left <= 0) {
      active.delete(id);
      finished.add(id);
      return;
    }
    a.timer = setT(() => ring(id), patternFor(a.type).intervalMs);
  };

  const stop = (id: string, markFinished: boolean) => {
    const a = active.get(id);
    if (a) {
      clearT(a.timer);
      active.delete(id);
    }
    if (markFinished) finished.add(id);
  };

  return {
    sync(desired) {
      const want = new Set(desired.map((d) => d.id));
      for (const id of [...active.keys()]) if (!want.has(id)) stop(id, false);
      // An id that left the desired set (acknowledged/read) and comes back would be a different alert; forget its history.
      for (const id of [...finished]) if (!want.has(id)) finished.delete(id);
      for (const d of desired) {
        if (active.has(d.id) || finished.has(d.id)) continue;
        active.set(d.id, { type: d.type, left: patternFor(d.type).cycles, timer: null });
        ring(d.id);
      }
      if (active.size === 0) setBlocked(false);
    },
    silence(id) {
      stop(id, true);
      if (active.size === 0) setBlocked(false);
    },
    stopAll() {
      for (const id of [...active.keys()]) stop(id, false);
      setBlocked(false);
    },
    resume() {
      if (!blocked) return;
      for (const [id, a] of active) {
        clearT(a.timer);
        a.timer = null;
        ring(id);
      }
    },
    isBlocked: () => blocked,
  };
}

// ------------------------------------------------------------------ browser tone (WebAudio, no asset to host)

type AudioCtor = typeof AudioContext;
let sharedCtx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
  } catch {
    return null;
  }
  return sharedCtx;
}

/** Call from a user gesture (pointerdown/keydown). Returns true when audio is running afterwards. */
export function unlockAudio(): boolean {
  const ctx = context();
  if (!ctx) return false;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx.state === 'running';
}

/** One ring. Emergency = three loud pulses, others = the familiar two-tone chime. false = no sound could be produced. */
export function playBrowserTone(type: RingerType): boolean {
  const ctx = context();
  if (!ctx) return false;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  if (ctx.state !== 'running') return false;
  try {
    const now = ctx.currentTime;
    const notes = type === 'emergency_call' ? [880, 1175, 880, 1175, 880, 1175] : [880, 1175];
    const peak = type === 'emergency_call' ? 0.3 : 0.15;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.16;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
    return true;
  } catch {
    return false;
  }
}

export function vibrateDevice(pattern: number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    /* optional */
  }
}
