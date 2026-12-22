import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Loader2, Mic, MicOff, PhoneOff, Radio } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EASE } from '@/lib/motion';
import { getVapiClient, VAPI_DEMO_ASSISTANT_ID } from '@/lib/vapi';
import { useDemoT } from '@/i18n/demoNamespace';
import { demoErrorKey, requestDemoVoiceSession, retryMinutes } from '@/lib/demo/demoClient';

type CallState = 'idle' | 'connecting' | 'active' | 'ended' | 'error';

interface TranscriptLine {
  role: 'assistant' | 'user';
  text: string;
}

const MAX_TRANSCRIPT_LINES = 50;
// The server picks the limit; this is how long past it the browser waits before hanging up itself.
const CLIENT_BACKSTOP_GRACE_SECONDS = 3;
const WARN_AT_SECONDS = 15;

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, totalSeconds);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

function isPermissionError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
}

function SarahVoiceOrb({ level, active, size }: { level: number; active: boolean; size: number }) {
  const bars = [0.5, 0.8, 1, 0.65, 0.4, 0.7, 0.5];
  const glow = active ? 1 + level * 0.5 : 1;
  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-hidden="true">
      <motion.span className={`absolute inset-0 rounded-full bg-accent/15 ${active ? '' : 'motion-safe:hidden'}`} animate={{ scale: glow * 1.12 }} transition={{ duration: 0.2, ease: 'easeOut' }} />
      <motion.span className={`absolute inset-[12%] rounded-full bg-accent/25 ${active ? '' : 'motion-safe:hidden'}`} animate={{ scale: glow }} transition={{ duration: 0.2, ease: 'easeOut' }} />
      {!active &&
        [0, -0.8, -1.6].map((delay) => (
          <span key={delay} className="absolute inset-0 hidden rounded-full bg-accent motion-safe:block motion-safe:animate-sonar" style={{ animationDelay: `${delay}s` }} />
        ))}
      <span className="relative flex h-[56%] w-[56%] items-center justify-center rounded-full bg-accent shadow-glow-accent">
        {active ? (
          <span className="flex items-center gap-[3px]">
            {bars.map((base, i) => (
              <motion.span
                key={i}
                className="w-[3px] rounded-full bg-on-accent"
                animate={{ height: `${Math.max(5, base * 22 * (0.4 + level * 1.6))}px` }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
              />
            ))}
          </span>
        ) : (
          <Mic size={Math.round(size * 0.24)} className="text-on-accent" />
        )}
      </span>
    </span>
  );
}

/**
 * "Talk to Sarah — live voice, in the browser." Order of operations on Start:
 *   1. microphone permission (so a denied mic never spends admission budget),
 *   2. server admission (`demo-voice-gate`: kill switch, per-client and global limits) — fails closed,
 *   3. Vapi web call to the dedicated DEMO assistant with the server-chosen maxDurationSeconds.
 * The browser also hangs up on its own shortly after the limit as a backstop. The hard spend ceiling must be set
 * in Vapi itself (docs/runbooks/public-demo.md): the public key and assistant id are public by design.
 */
export function VoiceDemoCard() {
  const { t } = useDemoT();
  const [state, setState] = useState<CallState>('idle');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0);
  const [duration, setDuration] = useState(0);
  const [maxSeconds, setMaxSeconds] = useState(120);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [endedByLimit, setEndedByLimit] = useState(false);

  const tickRef = useRef<number | null>(null);
  const backstopRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const ownsCallRef = useRef(false);
  const busyRef = useRef(false);
  const limitedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (backstopRef.current) window.clearTimeout(backstopRef.current);
    tickRef.current = null;
    backstopRef.current = null;
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    return () => {
      clearTimers();
      if (!ownsCallRef.current) return;
      try {
        getVapiClient().stop();
      } catch {
        // client was never initialized
      }
    };
  }, [clearTimers]);

  const fail = useCallback(
    (key: string, vars?: Record<string, unknown>) => {
      clearTimers();
      ownsCallRef.current = false;
      setErrorText(t(key, vars));
      setState('error');
    },
    [clearTimers, t],
  );

  const startCall = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    limitedRef.current = false;
    setEndedByLimit(false);
    setErrorText(null);
    setTranscript([]);
    setDuration(0);
    setMuted(false);
    setState('connecting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        fail('voice.micUnsupported');
        return;
      }
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch (err) {
        fail(isPermissionError(err) ? 'voice.micDenied' : 'voice.callFailed');
        return;
      }

      const gate = await requestDemoVoiceSession();
      if (!gate.ok) {
        fail(demoErrorKey(gate.code), { minutes: retryMinutes(gate.retryAfterSeconds) });
        return;
      }
      setMaxSeconds(gate.maxDurationSeconds);

      let vapi;
      try {
        vapi = getVapiClient();
      } catch (err) {
        console.error('[voice-demo] Vapi client unavailable', err);
        fail('voice.callFailed');
        return;
      }
      vapi.removeAllListeners();

      vapi.on('call-start', () => {
        clearTimers();
        setState('active');
        tickRef.current = window.setInterval(() => setDuration((d) => d + 1), 1000);
        backstopRef.current = window.setTimeout(() => {
          limitedRef.current = true;
          try {
            vapi.stop();
          } catch {
            // already stopped
          }
        }, (gate.maxDurationSeconds + CLIENT_BACKSTOP_GRACE_SECONDS) * 1000);
      });
      vapi.on('call-end', () => {
        clearTimers();
        ownsCallRef.current = false;
        setEndedByLimit(limitedRef.current);
        setState((s) => (s === 'error' ? s : 'ended'));
      });
      vapi.on('volume-level', (level) => setVolume(level));
      vapi.on('message', (message) => {
        if (message.type === 'transcript' && message.transcriptType === 'final') {
          setTranscript((prev) => [...prev, { role: message.role, text: message.transcript }].slice(-MAX_TRANSCRIPT_LINES));
        }
      });
      vapi.on('error', (err) => {
        console.error('[voice-demo] Vapi error', err); // details stay in the console, never in the UI
        fail('voice.callFailed');
      });

      ownsCallRef.current = true;
      await vapi.start(VAPI_DEMO_ASSISTANT_ID, { maxDurationSeconds: gate.maxDurationSeconds });
    } catch (err) {
      console.error('[voice-demo] start failed', err);
      fail('voice.callFailed');
    } finally {
      busyRef.current = false;
    }
  }, [clearTimers, fail]);

  const endCall = useCallback(() => {
    try {
      getVapiClient().stop();
    } catch {
      // no-op
    }
    clearTimers();
    ownsCallRef.current = false;
    setState('ended');
  }, [clearTimers]);

  const toggleMute = useCallback(() => {
    try {
      getVapiClient().setMuted(!muted);
      setMuted((m) => !m);
    } catch {
      // no-op
    }
  }, [muted]);

  const remaining = maxSeconds - duration;
  const statusText =
    state === 'connecting' ? t('voice.connecting') : state === 'active' ? t('voice.live') : state === 'error' ? (errorText ?? '') : '';

  const ghostBtn =
    'focus-ring inline-flex min-h-touch items-center justify-center rounded-surface border border-border px-5 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary';
  const primaryBtn =
    'focus-ring inline-flex min-h-touch items-center justify-center gap-2 rounded-surface bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent shadow-glow-accent transition-all hover:brightness-110 active:scale-[0.97]';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5, ease: EASE }}
      className="relative flex h-[520px] max-h-[calc(100svh-7rem)] min-h-[440px] flex-col overflow-hidden rounded-overlay border border-accent/30 bg-bg-secondary shadow-card dark:shadow-card-dark sm:h-[560px]"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {statusText}
      </p>

      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-bg-tertiary/60 px-4 py-3 sm:px-5 sm:py-3.5">
        <Radio size={15} aria-hidden="true" className="shrink-0 text-accent" />
        <p className="min-w-0 flex-1 truncate text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-text-secondary sm:text-xs sm:tracking-[0.16em]">
          {t('voice.title')}
        </p>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-[0.625rem] font-bold uppercase tracking-wide text-on-accent">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-on-accent" aria-hidden="true" />
          {t('voice.ribbon')}
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center px-5 py-5 text-center sm:px-8">
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
        <AnimatePresence mode="wait">
          {state === 'idle' && (
            <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative flex w-full flex-col items-center gap-4">
              <SarahVoiceOrb level={0} active={false} size={104} />
              <p className="max-w-[300px] text-sm leading-relaxed text-text-secondary">{t('voice.idleHint')}</p>
              <button
                type="button"
                onClick={() => void startCall()}
                className="focus-ring inline-flex min-h-touch w-full max-w-xs items-center justify-center gap-2 rounded-surface bg-accent px-6 py-3.5 text-base font-semibold text-on-accent shadow-card transition-all hover:brightness-110 hover:shadow-glow-accent active:scale-[0.97]"
              >
                <Mic size={18} aria-hidden="true" />
                {t('voice.start')}
              </button>
              <p className="inline-flex items-center gap-1.5 text-[0.6875rem] text-text-muted">{t('voice.aiNotice')}</p>
              <p className="max-w-[300px] text-[0.6875rem] leading-relaxed text-text-muted">{t('voice.privacy', { minutes: Math.round(maxSeconds / 60) })}</p>
            </motion.div>
          )}

          {state === 'connecting' && (
            <motion.div key="connecting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative flex flex-col items-center gap-4">
              <SarahVoiceOrb level={0} active={false} size={88} />
              <p className="inline-flex items-center gap-2 text-sm text-text-secondary">
                <Loader2 size={16} aria-hidden="true" className="animate-spin text-accent" />
                {t('voice.connecting')}
              </p>
            </motion.div>
          )}

          {state === 'active' && (
            <motion.div key="active" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative flex min-h-0 w-full flex-1 flex-col items-center gap-3">
              <div className="flex shrink-0 items-center gap-3">
                <SarahVoiceOrb level={volume} active size={72} />
                <div className="text-start">
                  <p className="text-sm font-semibold text-text-primary">{t('voice.live')}</p>
                  <p className={`text-xs tabular-nums ${remaining <= WARN_AT_SECONDS ? 'font-semibold text-danger' : 'text-text-secondary'}`}>
                    {t('voice.timeLeft', { time: formatDuration(remaining) })}
                  </p>
                </div>
              </div>

              <div
                ref={scrollRef}
                aria-live="polite"
                className="min-h-0 w-full flex-1 space-y-2 overflow-y-auto rounded-surface border border-border bg-bg-primary px-3 py-3 text-start [scrollbar-width:thin]"
              >
                {transcript.length === 0 ? (
                  <p className="py-4 text-center text-xs text-text-muted">{t('voice.listening')}</p>
                ) : (
                  transcript.map((line, i) => (
                    <div key={i} className={`flex ${line.role === 'assistant' ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[88%] break-words rounded-control px-3 py-2 text-[0.8125rem] leading-relaxed ${
                          line.role === 'assistant' ? 'bg-accent/10 text-text-primary' : 'bg-bg-tertiary text-text-primary'
                        }`}
                      >
                        <span className={`mb-0.5 block text-[0.6875rem] font-semibold ${line.role === 'assistant' ? 'text-accent' : 'text-text-secondary'}`}>
                          {line.role === 'assistant' ? t('voice.sarah') : t('voice.you')}
                        </span>
                        {line.text}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex shrink-0 items-center gap-4 pb-[max(0px,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? t('voice.unmute') : t('voice.mute')}
                  aria-pressed={muted}
                  className={`focus-ring flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                    muted ? 'border-danger/40 bg-danger/10 text-danger' : 'border-border bg-bg-secondary text-text-primary hover:border-accent/40'
                  }`}
                >
                  {muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={endCall}
                  aria-label={t('voice.end')}
                  className="focus-ring flex h-12 w-12 items-center justify-center rounded-full bg-danger text-on-danger transition-opacity hover:brightness-110"
                >
                  <PhoneOff size={18} aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          )}

          {state === 'ended' && (
            <motion.div key="ended" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative flex w-full flex-col items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
                <Mic size={22} aria-hidden="true" />
              </span>
              {endedByLimit && <p className="max-w-[280px] text-xs font-semibold text-text-primary">{t('voice.timeLimit', { minutes: Math.round(maxSeconds / 60) })}</p>}
              <p className="max-w-[300px] text-sm leading-relaxed text-text-secondary">{t('voice.endedText')}</p>
              <div className="flex w-full max-w-xs flex-col items-stretch gap-2 sm:max-w-none sm:flex-row sm:justify-center">
                <Link to="/signup" className={primaryBtn}>
                  {t('voice.startTrial')}
                  <ArrowRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />
                </Link>
                <button type="button" onClick={() => void startCall()} className={ghostBtn}>
                  {t('voice.again')}
                </button>
              </div>
            </motion.div>
          )}

          {state === 'error' && (
            <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative flex w-full flex-col items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
                <AlertCircle size={22} aria-hidden="true" />
              </span>
              <p className="max-w-[300px] text-sm leading-relaxed text-text-secondary">{errorText}</p>
              <button type="button" onClick={() => void startCall()} className={`${ghostBtn} w-full max-w-xs`}>
                {t('voice.tryAgain')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
