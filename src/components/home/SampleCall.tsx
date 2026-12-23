import { ArrowRight, Pause, Phone, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from 'react';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { SARAH_PHONE_DISPLAY, SARAH_SAMPLE_AUDIO, SITE_URL } from '@/lib/homeContent';
import { trackHomeCta, trackSampleCall } from '@/lib/homeAnalytics';
import { activeLineIndex, formatClock, isoDuration, type SampleCallData } from '@/lib/sarahSampleCall';
import { container, eyebrow, h2, lead, panel } from './sectionStyles';

const PHONE_HREF = `tel:${SARAH_PHONE_DISPLAY.replace(/[^\d+]/g, '')}`;
const RATES = [1, 1.25, 1.5] as const;
const PROGRESS_STEPS = [25, 50, 75] as const;
const SKIP_BACK_SECONDS = 10;
const SEEK_STEP_SECONDS = 5;

const iconButton =
  'focus-ring inline-flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-full border border-border bg-bg-secondary px-3 text-sm font-semibold text-text-primary hover:bg-bg-tertiary';

/**
 * Homepage "Sample call": a recording of a real call answered by Sarah, with a waveform you can scrub,
 * a transcript that follows the audio, and a way to call Sarah yourself.
 * Renders nothing while SARAH_SAMPLE_AUDIO is null, so no placeholder ever ships. The clip, its waveform and its
 * timed transcript are generated from a real, consented recording by scripts/prepare-sample-call.mjs.
 */
export function SampleCall() {
  const clip = SARAH_SAMPLE_AUDIO;
  if (!clip) return null;
  return <SampleCallSection clip={clip} />;
}

function SampleCallSection({ clip }: { clip: SampleCallData }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const lineRefs = useRef<(HTMLLIElement | null)[]>([]);
  const firedRef = useRef<Set<number>>(new Set());
  const startedRef = useRef(false);
  const lastTickRef = useRef(0);

  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(clip.durationSeconds);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<(typeof RATES)[number]>(1);
  const [failed, setFailed] = useState(false);

  const fraction = duration > 0 ? Math.min(1, time / duration) : 0;
  const active = useMemo(() => activeLineIndex(clip.transcript, time), [clip.transcript, time]);

  // Smooth waveform progress while playing (timeupdate alone only fires ~4 times a second).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const a = audioRef.current;
      if (a && Math.abs(a.currentTime - last) >= 0.08) {
        last = a.currentTime;
        setTime(a.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Keep the spoken line visible inside the transcript box without ever scrolling the page itself.
  useEffect(() => {
    if (!playing || active < 0) return;
    const list = listRef.current;
    const el = lineRefs.current[active];
    if (!list || !el) return;
    const lr = list.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.top < lr.top || er.bottom > lr.bottom) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      list.scrollTo({ top: list.scrollTop + (er.top - lr.top) - 16, behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [active, playing]);

  const seekTo = useCallback(
    (seconds: number) => {
      const a = audioRef.current;
      const t = Math.min(Math.max(0, seconds), duration);
      if (a) a.currentTime = t;
      lastTickRef.current = t;
      setTime(t);
    },
    [duration],
  );

  const play = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.play().catch(() => setFailed(true));
  }, []);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) play();
    else a.pause();
  }, [play]);

  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
    if (audioRef.current) audioRef.current.playbackRate = next;
    setRate(next);
  };

  const onFail = () => {
    if (failed) return;
    setFailed(true);
    setPlaying(false);
    trackSampleCall('error');
  };

  const onTimeUpdate = (e: SyntheticEvent<HTMLAudioElement>) => {
    const a = e.currentTarget;
    if (!a.duration) return;
    const jumped = Math.abs(a.currentTime - lastTickRef.current) > 1.5; // a seek is not listening
    lastTickRef.current = a.currentTime;
    if (jumped) return;
    const pct = (a.currentTime / a.duration) * 100;
    for (const step of PROGRESS_STEPS) {
      if (pct >= step && !firedRef.current.has(step)) {
        firedRef.current.add(step);
        trackSampleCall('progress', { percent: step });
      }
    }
  };

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    seekTo(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration);
  };

  const onSliderKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = {
      ArrowLeft: time - SEEK_STEP_SECONDS,
      ArrowDown: time - SEEK_STEP_SECONDS,
      ArrowRight: time + SEEK_STEP_SECONDS,
      ArrowUp: time + SEEK_STEP_SECONDS,
      PageDown: time - 15,
      PageUp: time + 15,
      Home: 0,
      End: duration,
    };
    if (e.key in keys) {
      e.preventDefault();
      seekTo(keys[e.key]);
    }
  };

  const jsonLd = useMemo(
    () =>
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'AudioObject',
        name: clip.synthetic ? 'Demo call with Sarah (AI-generated voices)' : 'A call answered by Sarah, Vireek’s AI receptionist',
        description: clip.synthetic ? 'Scripted demo call with AI-generated voices, with a full transcript.' : 'Recording of a real call answered by Sarah, published with the caller’s consent, with a full transcript.',
        contentUrl: `${SITE_URL}${clip.src}`,
        encodingFormat: 'audio/mp4',
        duration: isoDuration(clip.durationSeconds),
        uploadDate: clip.recordedOn,
        inLanguage: 'en',
        transcript: clip.transcript.map((l) => `${l.who}: ${l.text}`).join('\n'),
      }).replace(/</g, '\\u003c'),
    [clip],
  );

  const recordedLabel = useMemo(
    () => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${clip.recordedOn}T00:00:00Z`)),
    [clip.recordedOn],
  );

  return (
    <section id="sample-call" aria-labelledby="sample-call-heading" className="border-t border-border py-10 sm:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <div className={container}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <div>
            <p className={eyebrow}>Sample call</p>
            <h2 id="sample-call-heading" className={`${h2} !mt-2 !text-[24px] sm:!mt-3 sm:!text-4xl`}>{clip.synthetic ? 'Hear how Sarah handles a call' : 'Hear Sarah answer a real call'}</h2>
            <p className={`${lead} !mt-2 !text-[14px] sm:!mt-4 sm:!text-lg`}>
              {clip.synthetic
                ? 'A scripted demo with AI-generated voices. Follow the questions Sarah asks and read along.'
                : 'A recording of a call answered by Sarah, our AI receptionist. Listen to the voice, the pace and the questions she asks, and read along.'}
            </p>
            <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] sm:mt-6 sm:gap-x-8 sm:text-sm">
              <div>
                <dt className="text-text-secondary">Length</dt>
                <dd className="text-[13px] font-semibold text-text-primary sm:text-sm">{clip.durationLabel}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">{clip.synthetic ? 'Created' : 'Recorded'}</dt>
                <dd className="text-[13px] font-semibold text-text-primary sm:text-sm">{recordedLabel}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Published</dt>
                <dd className="text-[13px] font-semibold text-text-primary sm:text-sm">{clip.synthetic ? 'Demo, AI voices' : 'With the caller’s consent'}</dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-col gap-2 sm:mt-8 sm:flex-row sm:gap-3">
              <ButtonAnchor href={PHONE_HREF} variant="ink" size="lg" onClick={() => trackHomeCta('tour_cta', { target: 'sample_call_phone' })}>
                <Phone size={18} aria-hidden="true" />
                <span>Call Sarah: <span className="whitespace-nowrap">{SARAH_PHONE_DISPLAY}</span></span>
              </ButtonAnchor>
              <ButtonLink to="/signup" variant="secondary" size="lg" onClick={() => trackHomeCta('tour_cta', { target: 'sample_call_trial' })}>
                Start free trial
                <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
              </ButtonLink>
            </div>
          </div>

          <div className={`${panel} p-3 sm:p-6`}>
            <audio
              ref={audioRef}
              preload="none"
              onPlay={() => {
                setPlaying(true);
                if (!startedRef.current) {
                  startedRef.current = true;
                  trackSampleCall('play');
                }
              }}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false);
                trackSampleCall('complete');
              }}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onTimeUpdate={onTimeUpdate}
              onError={onFail}
            >
              <source src={clip.src} type="audio/mp4" onError={clip.altSrc ? undefined : onFail} />
              {clip.altSrc && <source src={clip.altSrc} type="audio/ogg; codecs=opus" onError={onFail} />}
            </audio>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? 'Pause the recording' : 'Play the recording'}
                className="focus-ring inline-flex h-[44px] w-[44px] shrink-0 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-cta text-on-cta shadow-sm hover:brightness-110 active:brightness-90"
              >
                {playing ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" className="translate-x-px" />}
              </button>

              {/* The waveform is a real slider: drag, click, or use the arrow, Page and Home/End keys. Always left-to-right, like every timeline. */}
              <div
                dir="ltr"
                role="slider"
                tabIndex={0}
                aria-label="Seek in the recording"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(time)}
                aria-valuetext={`${formatClock(time)} of ${formatClock(duration)}`}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  seekFromPointer(e);
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1) seekFromPointer(e);
                }}
                onKeyDown={onSliderKey}
                className="focus-ring flex h-12 min-w-0 flex-1 sm:h-16 cursor-pointer touch-pan-y items-center gap-px overflow-hidden sm:gap-[2px] rounded-lg"
              >
                {clip.peaks.map((p, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className={`min-w-px flex-1 rounded-full sm:min-w-[2px] ${i / clip.peaks.length < fraction ? 'bg-cta' : 'bg-border'}`}
                    style={{ height: `${p}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-sm tabular-nums text-text-secondary" aria-hidden="true">
                {formatClock(time)} / {formatClock(duration)}
              </p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => seekTo(time - SKIP_BACK_SECONDS)} className={iconButton} aria-label={`Go back ${SKIP_BACK_SECONDS} seconds`}>
                  <RotateCcw size={16} aria-hidden="true" />
                  {SKIP_BACK_SECONDS}
                </button>
                <button type="button" onClick={cycleRate} className={iconButton} aria-label={`Playback speed ${rate} times. Change speed`}>
                  {rate}×
                </button>
              </div>
            </div>

            {failed && (
              <p role="alert" className="mt-4 rounded-lg border border-danger-subtle-border bg-danger-subtle p-3 text-sm text-danger-text">
                The recording could not be played in this browser.{' '}
                <a href={clip.src} download className="font-semibold underline underline-offset-4">
                  Download it
                </a>{' '}
                or read the transcript below.
              </p>
            )}

            <h3 className="mt-6 text-sm font-semibold text-text-primary">Transcript</h3>
            <ol ref={listRef} aria-label="Call transcript" className="mt-3 flex max-h-[15rem] sm:max-h-[26rem] flex-col gap-2 overflow-y-auto pe-1">
              {clip.transcript.map((line, i) => {
                const isSarah = line.who === 'Sarah';
                const isActive = i === active;
                return (
                  <li
                    key={`${line.start}-${i}`}
                    ref={(el) => {
                      lineRefs.current[i] = el;
                    }}
                    aria-current={isActive ? 'true' : undefined}
                    className={`rounded-xl border px-3 py-2 sm:px-4 sm:py-3 ${isActive ? 'border-text-primary bg-bg-tertiary' : 'border-border'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        seekTo(line.start);
                        play();
                      }}
                      className="focus-ring block w-full rounded-md text-start"
                    >
                      <span className="flex items-center gap-2 text-[0.6875rem] font-semibold uppercase tracking-wide text-text-secondary">
                        <span className={`inline-block h-2 w-2 rounded-full ${isSarah ? 'bg-cta' : 'bg-text-secondary'}`} aria-hidden="true" />
                        {line.who}
                        <span className="tabular-nums font-medium normal-case tracking-normal">{formatClock(line.start)}</span>
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-text-primary">{line.text}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
