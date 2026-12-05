// Hands-free job summary (voice-first). Same facts as the pre-job brief (buildBriefItems), shorter, spoken in short parts
// with big pause / back / next controls. It never starts by itself: the technician starts it, ideally before driving.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipForward, Volume2 } from 'lucide-react';
import type { JobBrief } from '@/lib/technicianOS';
import { useVoiceLogT } from '@/i18n/voiceLogNamespace';
import { buildBriefItems } from '@/lib/voiceLog/preJobBrief';
import { buildHandsFreeChunks, clampIndex, nextIndex, prevIndex, progress } from '@/lib/voiceLog/handsFree';
import { renderBriefItem } from '@/components/technician/PreJobBriefCard';

type TFn = (key: string, opts?: Record<string, unknown>) => string;
type Status = 'idle' | 'playing' | 'paused' | 'done';
const SPEECH_LANG: Record<string, string> = { en: 'en-US', es: 'es-ES', fa: 'fa-IR' };
const BIG = 'focus-ring flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-lg px-4 py-3 text-base font-semibold';

export function HandsFreeBrief({ brief }: { brief: JobBrief }) {
  const { t, language } = useVoiceLogT();
  const tt = t as unknown as TFn;
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const chunks = useMemo(
    () => buildHandsFreeChunks(buildBriefItems(brief).map((i) => ({ text: renderBriefItem(i, tt), priority: i.priority }))),
    [brief, tt],
  );
  const [status, setStatus] = useState<Status>('idle');
  const [index, setIndex] = useState(0);
  const gen = useRef(0); // ignores onend/onerror of an utterance that was cancelled on purpose

  const stopSpeaking = () => { gen.current++; if (canSpeak) window.speechSynthesis.cancel(); };

  function speakFrom(i: number) {
    if (!canSpeak || chunks.length === 0) return;
    const idx = clampIndex(i, chunks.length);
    const mine = ++gen.current;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(chunks[idx]);
    u.lang = SPEECH_LANG[language.slice(0, 2)] ?? language;
    u.onend = () => {
      if (gen.current !== mine) return;
      const n = nextIndex({ index: idx, total: chunks.length });
      if (n === null) { setStatus('done'); setIndex(0); return; }
      setIndex(n);
      speakFrom(n);
    };
    u.onerror = () => { if (gen.current === mine) setStatus('paused'); };
    setIndex(idx);
    setStatus('playing');
    window.speechSynthesis.speak(u);
  }
  // pause keeps the current part, so resuming repeats it instead of skipping it
  const pause = () => { stopSpeaking(); setStatus('paused'); };
  const cursor = { index, total: chunks.length };

  useEffect(() => { stopSpeaking(); setStatus('idle'); setIndex(0); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [chunks]);
  useEffect(() => () => { gen.current++; if (canSpeak) window.speechSynthesis.cancel(); }, [canSpeak]);

  // Lock-screen / headset controls where the platform exposes them for this page. Not guaranteed: see docs/mobile/car-surfaces.md.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || status === 'idle') return undefined;
    const ms = navigator.mediaSession;
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => speakFrom(index)], ['pause', pause], ['nexttrack', () => speakFrom(nextIndex(cursor) ?? index)], ['previoustrack', () => speakFrom(prevIndex(cursor))],
    ];
    try {
      if (typeof MediaMetadata !== 'undefined') ms.metadata = new MediaMetadata({ title: tt('handsFreeTitle'), artist: 'Vireek' });
      for (const [a, h] of handlers) ms.setActionHandler(a, h);
    } catch { /* unsupported action: ignore */ }
    return () => { try { for (const [a] of handlers) ms.setActionHandler(a, null); } catch { /* ignore */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, index, chunks]);

  if (chunks.length === 0) return null;
  const { position, total } = progress(cursor);
  return (
    <section aria-labelledby="handsfree-title" className="space-y-3 rounded-lg border border-border bg-bg-secondary p-3">
      <h2 id="handsfree-title" className="flex items-center gap-2 text-base font-semibold text-text-primary"><Volume2 className="h-5 w-5" aria-hidden="true" />{tt('handsFreeTitle')}</h2>
      <p className="text-sm text-text-secondary">{tt('handsFreeIntro')}</p>
      {!canSpeak ? <p className="text-sm text-text-secondary">{tt('briefNoSpeech')}</p> : (
        <>
          <div className="flex gap-2">
            {status === 'playing'
              ? <button type="button" onClick={pause} className={`${BIG} bg-accent text-on-accent`}><Pause className="h-5 w-5" aria-hidden="true" />{tt('handsFreePause')}</button>
              : <button type="button" onClick={() => speakFrom(status === 'paused' ? index : 0)} className={`${BIG} bg-accent text-on-accent`}><Play className="h-5 w-5" aria-hidden="true" />{status === 'paused' ? tt('handsFreeResume') : tt('handsFreePlay')}</button>}
          </div>
          {status !== 'idle' && (
            <div className="flex gap-2">
              <button type="button" onClick={() => speakFrom(prevIndex(cursor))} disabled={status === 'done'} className={`${BIG} border border-border text-text-primary disabled:opacity-50`}><RotateCcw className="h-5 w-5" aria-hidden="true" />{tt('handsFreeBack')}</button>
              <button type="button" onClick={() => speakFrom(nextIndex(cursor) ?? index)} disabled={status === 'done' || nextIndex(cursor) === null} className={`${BIG} border border-border text-text-primary disabled:opacity-50`}><SkipForward className="h-5 w-5" aria-hidden="true" />{tt('handsFreeNext')}</button>
            </div>
          )}
          <p role="status" aria-live="polite" className="text-xs text-text-secondary">{status === 'done' ? tt('handsFreeDone') : status === 'idle' ? '' : tt('handsFreeProgress', { position, total })}</p>
        </>
      )}
    </section>
  );
}
