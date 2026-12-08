import { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, ScanLine, X } from 'lucide-react';
import { scanNameplate } from '@/lib/equipmentNameplate';
import {
  AR_ERROR_MESSAGES, AR_INITIAL, arReducer, cameraSupportProblem, classifyCameraError, deriveSteps, overlayChips,
  stepProgress, stepViews,
} from '@/lib/arAssist';

interface Props {
  jobId: string;
}

const MAX_EDGE_PX = 2048;

/**
 * AR assist PROTOTYPE (flag: ar_assist_prototype). Web camera view -> capture the data plate -> recognition results and
 * checklist steps are overlaid on the captured photo. Mobile web only, no native code, no WebXR session.
 * It only READS the plate (autoCreate: false); adding the unit to the job stays with "Scan data plate".
 * The recognition result has no bounding boxes, so the overlay is a fixed panel and is not positioned on the plate.
 */
export function ArAssistCard({ jobId }: Props) {
  const uid = useId();
  const [state, dispatch] = useReducer(arReducer, AR_INITIAL);
  const [readError, setReadError] = useState<string | null>(null);
  const [stillUrl, setStillUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stillRef = useRef<string | null>(null);
  const sessionRef = useRef(0); // bumped on stop/unmount so a late scan result cannot revive a closed session

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const setStill = useCallback((url: string | null) => {
    if (stillRef.current) URL.revokeObjectURL(stillRef.current);
    stillRef.current = url;
    setStillUrl(url);
  }, []);

  useEffect(() => () => {
    sessionRef.current += 1;
    releaseStream();
    if (stillRef.current) URL.revokeObjectURL(stillRef.current);
  }, [releaseStream]);

  // (Re)attach the stream whenever the live <video> mounts.
  useEffect(() => {
    const v = videoRef.current;
    if (state.phase === 'live' && v && streamRef.current) {
      v.srcObject = streamRef.current;
      void v.play().catch(() => { /* autoplay blocked: the user can still capture once frames arrive */ });
    }
  }, [state.phase]);

  const start = async () => {
    setReadError(null);
    setStill(null);
    dispatch({ type: 'START' });
    const problem = cameraSupportProblem({
      isSecureContext: typeof window !== 'undefined' && window.isSecureContext,
      hasMediaDevices: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
    });
    if (problem) { dispatch({ type: 'CAMERA_FAILED', code: problem }); return; }
    const session = ++sessionRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (session !== sessionRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      dispatch({ type: 'CAMERA_READY' });
    } catch (e) {
      if (session !== sessionRef.current) return;
      dispatch({ type: 'CAMERA_FAILED', code: classifyCameraError((e as { name?: string })?.name) });
    }
  };

  const stop = () => {
    sessionRef.current += 1;
    releaseStream();
    setStill(null);
    setReadError(null);
    dispatch({ type: 'STOP' });
  };

  const capture = async () => {
    const v = videoRef.current;
    if (state.phase !== 'live' || !v || !v.videoWidth || !v.videoHeight) {
      setReadError('The camera is not ready yet. Wait a moment and try again.');
      return;
    }
    const session = sessionRef.current;
    setReadError(null);
    const scale = Math.min(1, MAX_EDGE_PX / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) { setReadError(AR_ERROR_MESSAGES.camera_error); return; }
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
    if (!blob) { setReadError(AR_ERROR_MESSAGES.camera_error); return; }

    dispatch({ type: 'CAPTURE' });
    setStill(URL.createObjectURL(blob));
    try {
      const file = new File([blob], `ar-plate-${Date.now()}.jpg`, { type: 'image/jpeg' });
      const { scan } = await scanNameplate({ file, jobId, autoCreate: false });
      if (session !== sessionRef.current) return;
      dispatch({ type: 'READ_OK', scan });
    } catch (e) {
      if (session !== sessionRef.current) return;
      setReadError(e instanceof Error && e.message ? e.message : AR_ERROR_MESSAGES.read_failed);
      dispatch({ type: 'READ_FAILED' });
    }
  };

  const heading = (
    <h2 id={`${uid}-h`} className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-text-primary">
      <ScanLine className="h-4 w-4 text-accent" aria-hidden="true" /> AR assist <span className="rounded-full bg-bg-tertiary px-2 py-0.5 text-[10px] font-semibold uppercase text-text-secondary">Prototype</span>
    </h2>
  );

  return (
    <section className="rounded-lg border border-border bg-bg-secondary p-3" aria-labelledby={`${uid}-h`}>
      {heading}
      <div aria-live="polite">
        {state.phase === 'idle' && (
          <>
            <p className="mb-3 text-xs text-text-secondary">Open the camera, frame the unit&apos;s data plate and capture it. What Vireek read and the checks still open appear right on the photo.</p>
            <button type="button" onClick={() => void start()} className="focus-ring flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border py-3 text-sm font-semibold text-text-primary">
              <Camera className="h-4 w-4" aria-hidden="true" /> Open camera
            </button>
          </>
        )}

        {state.phase === 'requesting' && (
          <p className="flex items-center gap-2 py-3 text-sm text-text-secondary" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Starting the camera…</p>
        )}

        {state.phase === 'error' && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-danger">{AR_ERROR_MESSAGES[state.code]}</p>
            <div className="flex gap-2">
              {(state.code === 'permission_denied' || state.code === 'camera_error') && (
                <button type="button" onClick={() => void start()} className="focus-ring min-h-[44px] flex-1 rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent">Try again</button>
              )}
              <button type="button" onClick={stop} className="focus-ring min-h-[44px] rounded-lg border border-border px-3 text-sm font-medium text-text-primary">Close</button>
            </div>
          </div>
        )}

        {state.phase === 'live' && (
          <div className="space-y-2">
            <div className="relative overflow-hidden rounded-lg bg-bg-tertiary">
              <video ref={videoRef} playsInline muted autoPlay className="aspect-[4/3] w-full object-cover" aria-label="Camera preview" />
              <div className="pointer-events-none absolute inset-6 rounded-md border-2 border-dashed border-white/80" aria-hidden="true" />
              <p className="pointer-events-none absolute inset-x-2 top-2 rounded-md bg-overlay/70 px-2 py-1 text-center text-xs text-white">Fit the whole data plate inside the frame</p>
            </div>
            {readError && <p role="alert" className="text-sm text-danger">{readError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => void capture()} className="focus-ring flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent">
                <Camera className="h-4 w-4" aria-hidden="true" /> Capture plate
              </button>
              <button type="button" onClick={stop} className="focus-ring min-h-[44px] rounded-lg border border-border px-3 text-sm font-medium text-text-primary">Close</button>
            </div>
          </div>
        )}

        {state.phase === 'reading' && (
          <div className="space-y-2">
            {stillUrl && <img src={stillUrl} alt="Captured data plate" className="aspect-[4/3] w-full rounded-lg object-cover opacity-60" />}
            <p className="flex items-center gap-2 text-sm text-text-secondary" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Reading the data plate…</p>
          </div>
        )}

        {state.phase === 'result' && (() => {
          const steps = deriveSteps(state.scan);
          const views = stepViews(steps, state.confirmed);
          const chips = overlayChips(state.scan);
          const { done, total } = stepProgress(views);
          return (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-lg bg-bg-tertiary">
                {stillUrl && <img src={stillUrl} alt="Captured data plate" className="aspect-[3/4] w-full object-cover" />}
                <div className="absolute inset-x-2 top-2 rounded-md bg-overlay/80 p-2 text-white">
                  {chips.length === 0 ? (
                    <p className="text-xs">Nothing could be read from this photo.</p>
                  ) : (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      {chips.map((c) => (
                        <div key={c.id} className="min-w-0">
                          <dt className="opacity-80">{c.label}</dt>
                          <dd className="break-words font-semibold">{c.value}{c.uncertain && <span className="ms-1 font-normal opacity-90">(check)</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
                <div className="absolute inset-x-2 bottom-2 max-h-[55%] overflow-y-auto rounded-md bg-overlay/80 p-2 text-white">
                  <p className="mb-1 text-xs font-semibold">Checklist {done}/{total}</p>
                  <ul className="space-y-0.5">
                    {views.map((s) => (
                      <li key={s.id}>
                        <label className={`flex min-h-[44px] items-center gap-2 text-xs ${s.status === 'review' ? 'cursor-pointer' : ''}`}>
                          <input
                            type="checkbox"
                            className="h-5 w-5 flex-shrink-0 accent-current"
                            checked={s.status === 'done' || s.confirmed}
                            disabled={s.status !== 'review'}
                            onChange={() => dispatch({ type: 'TOGGLE_STEP', id: s.id })}
                          />
                          <span className="min-w-0">
                            <span className="font-medium">{s.label}</span>
                            {s.status !== 'done' && !s.confirmed && s.hint && <span className="block opacity-90">{s.hint}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {done === total && (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-success"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> All checks complete</p>
              )}
              <p className="text-[11px] text-text-secondary">Prototype: this only reads the plate. To add the unit to this job, use Scan data plate. Read results are drafts; confirm them against the physical label.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setStill(null); dispatch({ type: 'RETAKE' }); }} className="focus-ring min-h-[44px] flex-1 rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent">Retake</button>
                <button type="button" onClick={stop} className="focus-ring flex min-h-[44px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-medium text-text-primary"><X className="h-4 w-4" aria-hidden="true" /> Close</button>
              </div>
            </div>
          );
        })()}
      </div>
    </section>
  );
}
