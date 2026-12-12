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

function LiveWaveform({ level }: { level: number }) {
  const bars = [0.5, 0.8, 1, 0.65, 0.4, 0.7, 0.5];
  return (
    <div className="flex items-end gap-[3px]" aria-hidden="true">
      {bars.map((base, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-bg-secondary/90"
          animate={{ height: `${Math.max(6, base * 24 * (0.4 + level * 1.6))}px` }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
        />
      ))}
    </div>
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5, ease: EASE }}
      className="relative flex h-[440px] flex-col overflow-hidden rounded-overlay border border-accent/30 bg-bg-secondary shadow-card dark:shadow-card-dark sm:h-[520px]"
    >
      <div className="absolute end-4 top-4 z-raised rounded-full bg-accent px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wide text-on-accent">
        {t('voice.ribbon')}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {statusText}
      </p>

      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-bg-tertiary/60 px-4 py-3.5 sm:px-5 sm:py-4">
        <Radio size={15} className="text-accent sm:size-4" />
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary sm:text-sm sm:tracking-[0.18em]">{t('voice.title')}</p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-6 py-6 text-center">
        <AnimatePresence mode="wait">
          {state === 'idle' && (
            <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent">
                <Mic size={26} />
              </span>
              <p className="max-w-[260px] text-sm text-text-secondary">{t('voice.idleHint')}</p>
              <button
                type="button"
                onClick={() => void startCall()}
                className="focus-ring inline-flex items-center gap-2 rounded-surface bg-accent px-6 py-3.5 text-base font-semibold text-on-accent shadow-card transition-all hover:brightness-110 hover:shadow-glow-accent active:scale-[0.97]"
              >
                <Mic size={18} />
                {t('voice.start')}
              </button>
              <p className="text-[0.6875rem] text-text-muted">{t('voice.aiNotice')}</p>
              <p className="max-w-[280px] text-[0.6875rem] text-text-muted">{t('voice.privacy', { minutes: Math.round(maxSeconds / 60) })}</p>
            </motion.div>
          )}

          {state === 'connecting' && (
            <motion.div key="connecting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3">
              <Loader2 size={28} className="animate-spin text-accent" />
              <p className="text-sm text-text-secondary">{t('voice.connecting')}</p>
            </motion.div>
          )}

          {state === 'active' && (
            <motion.div key="active" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex min-h-0 w-full flex-1 flex-col items-center gap-4">
              <div className="flex shrink-0 items-center gap-3">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent">
                  <LiveWaveform level={volume} />
                </span>
                <div className="text-start">
                  <p className="text-sm font-semibold text-text-primary">{t('voice.live')}</p>
                  <p className={`text-xs ${remaining <= WARN_AT_SECONDS ? 'font-semibold text-danger' : 'text-text-secondary'}`}>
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
                  <p className="text-center text-xs text-text-muted">{t('voice.listening')}</p>
                ) : (
                  transcript.map((line, i) => (
                    <div key={i} className={`flex ${line.role === 'assistant' ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[85%] break-words rounded-control px-2.5 py-1.5 text-xs leading-relaxed ${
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

              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? t('voice.unmute') : t('voice.mute')}
                  aria-pressed={muted}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-surface border border-border bg-bg-secondary text-text-primary transition-colors hover:border-accent/40"
                >
                  {muted ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
                <button
                  type="button"
                  onClick={endCall}
                  aria-label={t('voice.end')}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-surface bg-danger text-on-danger transition-opacity hover:brightness-110"
                >
                  <PhoneOff size={18} />
                </button>
              </div>
            </motion.div>
          )}

          {state === 'ended' && (
            <motion.div key="ended" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
                <Mic size={22} />
              </span>
              {endedByLimit && <p className="max-w-[260px] text-xs font-semibold text-text-primary">{t('voice.timeLimit', { minutes: Math.round(maxSeconds / 60) })}</p>}
              <p className="max-w-[260px] text-sm text-text-secondary">{t('voice.endedText')}</p>
              <div className="flex flex-col items-center gap-2 sm:flex-row">
                <Link
                  to="/signup"
                  className="focus-ring inline-flex items-center gap-2 rounded-surface bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent shadow-glow-accent hover:brightness-110"
                >
                  {t('voice.startTrial')}
                  <ArrowRight size={15} className="rtl:-scale-x-100" />
                </Link>
                <button
                  type="button"
                  onClick={() => void startCall()}
                  className="focus-ring rounded-surface border border-border px-5 py-2.5 text-sm font-semibold text-text-secondary hover:border-accent/40 hover:text-text-primary"
                >
                  {t('voice.again')}
                </button>
              </div>
            </motion.div>
          )}

          {state === 'error' && (
            <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3">
              <AlertCircle size={24} className="text-danger" />
              <p className="max-w-[280px] text-sm text-text-secondary">{errorText}</p>
              <button
                type="button"
                onClick={() => void startCall()}
                className="focus-ring rounded-surface border border-border px-5 py-2.5 text-sm font-semibold text-text-secondary hover:border-accent/40 hover:text-text-primary"
              >
                {t('voice.tryAgain')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
