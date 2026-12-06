// src/pages/KioskPage.tsx
//
// /kiosk: shared-tablet technician check-in. No login on the device. Flow:
//   unpaired -> (pairing code) -> locked (pick your name) -> PIN -> unlocked (clock, break, jobs) -> auto-lock.
// Rules this page keeps:
//   - No browser chrome dependencies: no links, no new windows, no alert/confirm/prompt, no reliance on the back button
//     or address bar, no fullscreen requirement. Wake Lock is a best-effort extra.
//   - Minimal permissions: it never asks for location, camera, microphone or notifications.
//   - The PIN exists only in component state, is cleared after every attempt, on lock and on unmount, and is never logged.
//   - Idle auto-lock (device-configured), lock when the tab is hidden, auto-lock after clock in/out.
//   - Timestamps come from the server. Retries reuse one request id, so a double tap cannot clock twice.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, Lock, LogIn, LogOut, Play, Square, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PinPad } from '@/components/kiosk/PinPad';
import { useKioskT } from '@/i18n/kioskNamespace';
import {
  availability,
  clearDeviceToken,
  formatPairingCode,
  loadDeviceToken,
  lockWarningSeconds,
  messageKeyForCode,
  newRequestId,
  normalizePairingCode,
  saveDeviceToken,
  shouldLock,
  splitRetry,
  DEFAULT_IDLE_LOCK_SECONDS,
  type KioskActionType,
  type KioskMessageKey,
  type KioskRoster,
  type KioskState,
} from '@/lib/kiosk';
import { KioskError, fetchRoster, lockKioskSession, pairDevice, performKioskAction, unlockKiosk } from '@/lib/kioskApi';

type Phase = 'booting' | 'unpaired' | 'locked' | 'unlocked' | 'offline';
interface Notice {
  key: KioskMessageKey;
  minutes?: number;
  seconds?: number;
}

type WakeLockLike = { release: () => Promise<void> };
type NavWithWakeLock = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> } };

const TICK_MS = 1000;
const DONE_LOCK_MS = 5000;
const ROSTER_REFRESH_MS = 5 * 60_000;

function deviceStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center bg-bg-primary px-4 py-8 text-text-primary" data-testid="kiosk-root">
      <div className="w-full max-w-2xl">{children}</div>
    </main>
  );
}

function NoticeBox({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="mb-4 rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-center text-base text-danger">
      {text}
    </p>
  ) : null;
}

export function KioskPage() {
  const { t, language } = useKioskT();

  const [phase, setPhase] = useState<Phase>('booting');
  const [roster, setRoster] = useState<KioskRoster | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<KioskActionType | null>(null);
  const [kioskState, setKioskState] = useState<KioskState | null>(null);
  const [warning, setWarning] = useState<number | null>(null);
  const [done, setDone] = useState(false);

  const tokenRef = useRef<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const idleSecondsRef = useRef(DEFAULT_IDLE_LOCK_SECONDS);
  const lastActivityRef = useRef(Date.now());
  const pendingRef = useRef<{ key: string; id: string } | null>(null);
  const aliveRef = useRef(true);
  const doneTimer = useRef<number | null>(null);

  // ---- page hygiene: never indexed, never leak anything via Referer ----
  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow, noarchive';
    const referrer = document.createElement('meta');
    referrer.name = 'referrer';
    referrer.content = 'no-referrer';
    document.head.append(robots, referrer);
    const previousTitle = document.title;
    document.title = t('page.title');
    return () => {
      robots.remove();
      referrer.remove();
      document.title = previousTitle;
    };
  }, [t]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (doneTimer.current) window.clearTimeout(doneTimer.current);
    };
  }, []);

  const touch = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  const loadRoster = useCallback(async (): Promise<void> => {
    const token = tokenRef.current;
    if (!token) {
      setPhase('unpaired');
      return;
    }
    try {
      const r = await fetchRoster(token);
      if (!aliveRef.current) return;
      if (r === null) {
        clearDeviceToken(deviceStorage());
        tokenRef.current = null;
        setRoster(null);
        setNotice({ key: 'errors.invalidDevice' });
        setPhase('unpaired');
        return;
      }
      idleSecondsRef.current = r.idleLockSeconds;
      setRoster(r);
      setPhase((p) => (p === 'unlocked' ? p : 'locked'));
    } catch (e) {
      if (!aliveRef.current) return;
      // Keep whatever roster we already have; only a cold start shows the offline screen.
      setPhase((p) => (p === 'booting' ? 'offline' : p));
      if (!(e instanceof KioskError)) setNotice({ key: 'errors.generic' });
    }
  }, []);

  // ---- boot ----
  useEffect(() => {
    tokenRef.current = loadDeviceToken(deviceStorage());
    void loadRoster();
  }, [loadRoster]);

  // ---- lock: the single exit from an unlocked session ----
  const lock = useCallback(
    (next?: Notice | null) => {
      const token = tokenRef.current;
      const session = sessionRef.current;
      sessionRef.current = null;
      pendingRef.current = null;
      if (doneTimer.current) window.clearTimeout(doneTimer.current);
      setPin('');
      setSelectedId(null);
      setKioskState(null);
      setWorking(null);
      setWarning(null);
      setDone(false);
      setNotice(next ?? null);
      if (token && session) void lockKioskSession(token, session);
      setPhase(token ? 'locked' : 'unpaired');
      if (token) void loadRoster();
    },
    [loadRoster],
  );

  // ---- activity + idle clock (also resets the name/PIN screen so a half-typed PIN never lingers) ----
  useEffect(() => {
    if (phase !== 'unlocked' && phase !== 'locked') return undefined;
    const onActivity = () => touch();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    touch();
    const timer = window.setInterval(() => {
      const clock = { lastActivityMs: lastActivityRef.current, idleSeconds: idleSecondsRef.current };
      const now = Date.now();
      if (phase === 'unlocked') {
        if (shouldLock(clock, now)) lock({ key: 'errors.sessionEnded' });
        else setWarning(lockWarningSeconds(clock, now));
      } else if (selectedId && shouldLock(clock, now)) {
        setSelectedId(null);
        setPin('');
        touch();
      }
    }, TICK_MS);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(timer);
    };
  }, [phase, selectedId, lock, touch]);

  // ---- lock the moment the screen goes away (tablet sleeps, app switched) ----
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      if (sessionRef.current) lock(null);
      else {
        setPin('');
        setSelectedId(null);
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [lock]);

  // ---- a kiosk has no usable back button: swallow it so nobody lands on another page with the session open ----
  useEffect(() => {
    const guard = () => window.history.pushState(null, '', window.location.href);
    guard();
    window.addEventListener('popstate', guard);
    return () => window.removeEventListener('popstate', guard);
  }, []);

  // ---- refresh the name list while idle on the lock screen (new PINs, deactivated people) ----
  useEffect(() => {
    if (phase !== 'locked') return undefined;
    const timer = window.setInterval(() => void loadRoster(), ROSTER_REFRESH_MS);
    const onOnline = () => void loadRoster();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [phase, loadRoster]);

  // ---- keep the screen on (best effort, silently ignored where unsupported) ----
  useEffect(() => {
    let lockRef: WakeLockLike | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const nav = navigator as NavWithWakeLock;
        if (nav.wakeLock && document.visibilityState === 'visible') {
          const l = await nav.wakeLock.request('screen');
          if (cancelled) await l.release().catch(() => undefined);
          else lockRef = l;
        }
      } catch {
        /* unsupported or denied: fine */
      }
    };
    void request();
    const onVisible = () => document.visibilityState === 'visible' && void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lockRef?.release().catch(() => undefined);
    };
  }, []);

  // ------------------------------------------------------------------ handlers

  const submitPairing = async () => {
    const code = normalizePairingCode(codeInput);
    if (!code) {
      setNotice({ key: 'errors.invalidCode' });
      return;
    }
    setBusy(true);
    try {
      const res = await pairDevice(code);
      if (!aliveRef.current) return;
      if (!res.ok) {
        setNotice({ key: res.code === 'throttled' ? 'errors.throttled' : messageKeyForCode(res.code) });
        return;
      }
      tokenRef.current = res.token;
      saveDeviceToken(deviceStorage(), res.token);
      idleSecondsRef.current = res.idleLockSeconds;
      setCodeInput('');
      setNotice(null);
      await loadRoster();
    } catch {
      if (aliveRef.current) setNotice({ key: 'errors.generic' });
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  };

  const submitPin = async () => {
    const token = tokenRef.current;
    const attempt = pin;
    if (!token || !selectedId || busy) return;
    setPin(''); // clear immediately: the PIN is never kept after it is sent
    setBusy(true);
    try {
      const res = await unlockKiosk(token, selectedId, attempt);
      if (!aliveRef.current) return;
      if (res.ok) {
        sessionRef.current = res.session;
        idleSecondsRef.current = res.idleLockSeconds;
        touch();
        setKioskState(res.state);
        setNotice(null);
        setPhase('unlocked');
        return;
      }
      if (res.code === 'invalid_device') {
        clearDeviceToken(deviceStorage());
        tokenRef.current = null;
        setPhase('unpaired');
      }
      const retry = splitRetry(res.retryAfterSeconds ?? 0);
      setNotice({ key: messageKeyForCode(res.code), minutes: retry.minutes, seconds: retry.seconds });
      if (res.code === 'locked' || res.code === 'device_locked') setSelectedId(null);
    } catch {
      if (aliveRef.current) setNotice({ key: 'errors.generic' });
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  };

  const runAction = async (action: KioskActionType, jobId: string | null = null) => {
    const token = tokenRef.current;
    const session = sessionRef.current;
    if (!token || !session || working) return;
    touch();
    // Same action + job reuses the same request id until it succeeds, so a retry after a dropped response is idempotent.
    const key = `${action}:${jobId ?? ''}`;
    if (pendingRef.current?.key !== key) pendingRef.current = { key, id: newRequestId() };
    const requestId = pendingRef.current.id;
    setWorking(action);
    setNotice(null);
    try {
      const res = await performKioskAction(token, session, action, jobId, requestId);
      if (!aliveRef.current) return;
      if (res.code === 'session_ended') {
        lock({ key: 'errors.sessionEnded' });
        return;
      }
      if (res.code !== 'tc_retry') pendingRef.current = null;
      if (res.state) setKioskState(res.state);
      if (!res.ok) {
        setNotice({ key: messageKeyForCode(res.code) });
        return;
      }
      if (action === 'clock_in' || action === 'clock_out') {
        setDone(true);
        doneTimer.current = window.setTimeout(() => aliveRef.current && lock(null), DONE_LOCK_MS);
      }
    } catch {
      if (aliveRef.current) setNotice({ key: 'errors.generic' });
    } finally {
      if (aliveRef.current) setWorking(null);
    }
  };

  // ------------------------------------------------------------------ view helpers

  const timeFmt = useMemo(() => new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }), [language]);
  const fmtTime = (iso: string | null) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? timeFmt.format(d) : '';
  };
  const noticeText = notice ? t(notice.key, { minutes: notice.minutes ?? 0, seconds: notice.seconds ?? 0 }) : null;
  const selected = roster?.people.find((p) => p.id === selectedId) ?? null;

  const pinLabels = useMemo(
    () => ({
      digit: (d: string) => t('unlock.digit', { digit: d }),
      delete: t('unlock.delete'),
      clear: t('unlock.clear'),
      submit: busy ? t('unlock.submitting') : t('unlock.submit'),
      dots: (count: number) => t('unlock.dots', { count }),
    }),
    [t, busy],
  );

  const jobStatusLabel = (s: string) => {
    const known = ['scheduled', 'en_route', 'in_progress', 'completed', 'cancelled'];
    return t(`jobs.status.${known.includes(s) ? s : 'unknown'}`);
  };

  // ------------------------------------------------------------------ screens

  if (phase === 'booting') {
    return (
      <Frame>
        <p role="status" className="mt-24 text-center text-text-secondary">{t('page.loading')}</p>
      </Frame>
    );
  }

  if (phase === 'offline') {
    return (
      <Frame>
        <div className="mt-24 text-center" role="alert">
          <WifiOff aria-hidden="true" className="mx-auto mb-4 h-10 w-10 text-text-secondary" />
          <p className="mb-6 text-lg">{t('page.offline')}</p>
          <Button size="lg" onClick={() => { setPhase('booting'); void loadRoster(); }}>{t('page.retry')}</Button>
        </div>
      </Frame>
    );
  }

  if (phase === 'unpaired') {
    return (
      <Frame>
        <h1 className="mt-12 mb-3 text-center text-3xl font-semibold">{t('pair.title')}</h1>
        <p className="mb-6 text-center text-text-secondary">{t('pair.hint')}</p>
        <NoticeBox text={noticeText} />
        <form
          className="mx-auto max-w-sm"
          onSubmit={(e) => { e.preventDefault(); void submitPairing(); }}
        >
          <label htmlFor="kiosk-code" className="mb-2 block text-sm font-medium">{t('pair.codeLabel')}</label>
          <input
            id="kiosk-code"
            value={codeInput}
            onChange={(e) => setCodeInput(formatPairingCode(e.target.value.slice(0, 12)).slice(0, 9))}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            maxLength={9}
            aria-describedby="kiosk-code-hint"
            className="focus-ring mb-1 w-full rounded-control border border-border bg-bg-secondary px-4 py-4 text-center font-mono text-2xl uppercase tracking-widest text-text-primary"
          />
          <p id="kiosk-code-hint" className="mb-5 text-center text-sm text-text-secondary">{t('pair.codeHint')}</p>
          <Button type="submit" size="lg" fullWidth loading={busy} loadingLabel={t('pair.submitting')} disabled={!normalizePairingCode(codeInput)}>
            {t('pair.submit')}
          </Button>
        </form>
      </Frame>
    );
  }

  if (phase === 'locked') {
    const people = roster?.people ?? [];
    return (
      <Frame>
        <NoticeBox text={noticeText} />
        {selected ? (
          <section aria-labelledby="kiosk-pin-title" className="mt-6">
            <h1 id="kiosk-pin-title" className="mb-6 text-center text-2xl font-semibold">{t('unlock.enterPin', { name: selected.label })}</h1>
            <PinPad value={pin} onChange={setPin} onSubmit={() => void submitPin()} disabled={busy} labels={pinLabels} />
            <div className="mt-6 text-center">
              <Button variant="ghost" size="lg" onClick={() => { setSelectedId(null); setPin(''); setNotice(null); }}>
                {t('unlock.choose')}
              </Button>
            </div>
          </section>
        ) : (
          <section aria-labelledby="kiosk-who" className="mt-6">
            <h1 id="kiosk-who" className="mb-2 text-center text-3xl font-semibold">{t('unlock.title')}</h1>
            {roster?.name ? <p className="mb-6 text-center text-text-secondary">{roster.name}</p> : null}
            {people.length === 0 ? (
              <p className="rounded-control border border-border bg-bg-secondary p-6 text-center text-text-secondary">{t('unlock.noPeople')}</p>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {people.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="focus-ring min-h-16 w-full rounded-control border border-border bg-bg-secondary px-4 text-xl font-medium text-text-primary active:bg-bg-tertiary"
                      onClick={() => { setSelectedId(p.id); setNotice(null); touch(); }}
                    >
                      {p.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </Frame>
    );
  }

  // unlocked
  const state = kioskState;
  if (!state) return null;
  const can = availability(state);
  const currentJob = state.jobs.find((j) => j.id === state.shift.currentJobId) ?? null;
  const statusLine = !state.shift.open
    ? t('home.clockedOut')
    : state.shift.onBreak
      ? t('home.onBreak', { time: fmtTime(state.shift.breakStartedAt) })
      : t('home.clockedIn', { time: fmtTime(state.shift.clockInAt) });

  return (
    <Frame>
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{t('home.greeting', { name: state.person.name })}</h1>
          <p role="status" aria-live="polite" className="mt-1 text-lg text-text-secondary">{statusLine}</p>
          {state.shift.open ? (
            <p className="text-text-secondary">{currentJob ? t('home.currentJob', { job: `${currentJob.customer} · ${currentJob.service}` }) : t('home.noJob')}</p>
          ) : null}
        </div>
        <Button variant="secondary" size="lg" onClick={() => lock(null)}>
          <Lock aria-hidden="true" className="h-5 w-5" />
          {t('home.lockNow')}
        </Button>
      </header>

      <NoticeBox text={noticeText} />
      {done ? <p role="status" className="mb-4 rounded-control border border-border bg-bg-secondary px-4 py-3 text-center text-lg">{t('home.done')}</p> : null}
      {warning !== null ? <p role="status" className="mb-4 rounded-control border border-warning/40 bg-warning-subtle px-4 py-3 text-center">{t('home.lockWarning', { seconds: warning })}</p> : null}

      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {can.clockIn ? <ActionButton icon={<LogIn aria-hidden="true" className="h-6 w-6" />} label={t('actions.clockIn')} busyLabel={t('actions.working')} busy={working === 'clock_in'} disabled={working !== null || done} onClick={() => void runAction('clock_in')} /> : null}
        {can.clockOut ? <ActionButton icon={<LogOut aria-hidden="true" className="h-6 w-6" />} label={t('actions.clockOut')} busyLabel={t('actions.working')} busy={working === 'clock_out'} disabled={working !== null || done} onClick={() => void runAction('clock_out')} /> : null}
        {can.breakStart ? <ActionButton secondary icon={<Coffee aria-hidden="true" className="h-6 w-6" />} label={t('actions.breakStart')} busyLabel={t('actions.working')} busy={working === 'break_start'} disabled={working !== null || done} onClick={() => void runAction('break_start')} /> : null}
        {can.breakEnd ? <ActionButton icon={<Play aria-hidden="true" className="h-6 w-6" />} label={t('actions.breakEnd')} busyLabel={t('actions.working')} busy={working === 'break_end'} disabled={working !== null || done} onClick={() => void runAction('break_end')} /> : null}
        {can.clearJob ? <ActionButton secondary icon={<Square aria-hidden="true" className="h-6 w-6" />} label={t('actions.clearJob')} busyLabel={t('actions.working')} busy={working === 'clear_job'} disabled={working !== null || done} onClick={() => void runAction('clear_job')} /> : null}
      </div>

      <section aria-labelledby="kiosk-jobs">
        <h2 id="kiosk-jobs" className="mb-3 text-xl font-semibold">{t('jobs.title')}</h2>
        {state.jobs.length === 0 ? (
          <p className="rounded-control border border-border bg-bg-secondary p-5 text-text-secondary">{t('jobs.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {state.jobs.map((j) => {
              const isCurrent = j.id === state.shift.currentJobId;
              return (
                <li key={j.id} className={`rounded-control border p-4 ${isCurrent ? 'border-accent bg-bg-tertiary' : 'border-border bg-bg-secondary'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-medium">{j.customer}</p>
                      <p className="text-text-secondary">{[j.service, fmtTime(j.scheduledAt), jobStatusLabel(j.status)].filter(Boolean).join(' · ')}</p>
                      {isCurrent ? <p className="mt-1 text-sm font-medium text-accent">{t('jobs.current')}</p> : null}
                    </div>
                    {can.startJob && !isCurrent ? (
                      <Button variant="secondary" size="md" loading={working === 'start_job'} loadingLabel={t('actions.working')} disabled={working !== null || done} onClick={() => void runAction('start_job', j.id)}>
                        {t('actions.startJob')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="mt-8 text-center text-sm text-text-secondary">{t('home.lockedAt', { seconds: idleSecondsRef.current })}</p>
    </Frame>
  );
}

function ActionButton({ icon, label, busyLabel, busy, disabled, onClick, secondary = false }: { icon: React.ReactNode; label: string; busyLabel: string; busy: boolean; disabled: boolean; onClick: () => void; secondary?: boolean }) {
  return (
    <Button variant={secondary ? 'secondary' : 'primary'} size="lg" fullWidth loading={busy} loadingLabel={busyLabel} disabled={disabled} onClick={onClick}>
      {icon}
      {label}
    </Button>
  );
}
