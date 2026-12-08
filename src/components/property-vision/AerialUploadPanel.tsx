import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Plane, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/contexts/ToastContext';
import {
  AERIAL_SOURCE_OPTIONS, EMPTY_AERIAL_DRAFT, validateAerialDraft, type AerialDraft, type AerialSource,
} from '@/lib/aerialImagery';
import { MAX_PV_PHOTOS, analyzePropertyPhotos, uploadPropertyPhoto, type PvAnalyzeResult, type PvScope } from '@/lib/propertyVision';

interface Props {
  scope: PvScope;
  onDone: (result: PvAnalyzeResult) => void;
  onCancel?: () => void;
}

interface Picked { id: string; file: File; url: string }

/**
 * Upload aerial images (drone / satellite / aircraft) of a roof. Analysis only — Vireek never controls a drone.
 * Provenance (source, capture date, optional GPS) is typed in by the user and stored as declared, never as verified.
 * Device location is deliberately NOT requested: it says nothing about where the aerial image was taken.
 */
export function AerialUploadPanel({ scope, onDone, onCancel }: Props) {
  const { toast } = useToast();
  const uid = useId();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [draft, setDraft] = useState<AerialDraft>(EMPTY_AERIAL_DRAFT);
  const [label, setLabel] = useState('');
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'analyzing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<string[]>([]);
  const busy = phase !== 'idle';

  useEffect(() => () => { urlsRef.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const room = MAX_PV_PHOTOS - picked.length;
    const next = Array.from(list).filter((f) => f.type.startsWith('image/')).slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      urlsRef.current.push(url);
      return { id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`, file, url };
    });
    if (list.length > room) toast(`You can analyze up to ${MAX_PV_PHOTOS} images at a time.`, 'info');
    setPicked((p) => [...p, ...next]);
    if (inputRef.current) inputRef.current.value = '';
  };

  const set = <K extends keyof AerialDraft>(k: K, v: AerialDraft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setError(null); };

  const run = async () => {
    if (!picked.length || busy) return;
    const v = validateAerialDraft(draft, Date.now());
    if (!v.ok) { setError(v.error); return; }
    try {
      setPhase('uploading');
      const uploaded = await Promise.all(picked.map((p) => uploadPropertyPhoto(p.file, null)));
      setPhase('analyzing');
      const result = await analyzePropertyPhotos(scope, uploaded, { locationLabel: label.trim(), aerial: v.value });
      const n = result.findings.new.length + result.findings.worsened.length;
      toast(result.already_analyzed ? 'These images were already analyzed — nothing new to add.' : `Roof analysis complete — ${n} new or changed tag${n === 1 ? '' : 's'}.`, 'info');
      onDone(result);
      setPicked([]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not analyze these images.', 'error');
    } finally {
      setPhase('idle');
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-bg-secondary p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/10 text-accent"><Plane size={16} aria-hidden="true" /></span>
          <div>
            <h3 className="text-sm font-semibold text-text-primary">Analyze aerial images of a roof</h3>
            <p className="text-xs text-text-secondary">Upload drone, satellite or aircraft images you already have. Vireek tags visible roof conditions for you to verify.</p>
          </div>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Close aerial upload" className="focus-ring rounded-lg p-1.5 text-text-secondary hover:bg-bg-tertiary">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <input ref={inputRef} id={`${uid}-file`} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} disabled={busy} />

      {picked.length > 0 && (
        <ul className="mb-3 grid grid-cols-4 gap-2" aria-label="Selected aerial images">
          {picked.map((p) => (
            <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl border border-border bg-bg-tertiary">
              <img src={p.url} alt="Selected aerial image" className="h-full w-full object-cover" />
              {!busy && (
                <button type="button" onClick={() => setPicked((x) => x.filter((i) => i.id !== p.id))} aria-label="Remove image" className="focus-ring absolute right-1 top-1 rounded-full bg-overlay/60 p-1 text-white">
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Select label="Image source" required value={draft.source} onChange={(e) => set('source', e.target.value as AerialSource | '')} disabled={busy}>
          <option value="">Choose…</option>
          {AERIAL_SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <Input label="Date captured" required type="date" value={draft.capturedOn} onChange={(e) => set('capturedOn', e.target.value)} disabled={busy} />
        <Input label="Latitude (optional)" inputMode="decimal" placeholder="49.452100" value={draft.latitude} onChange={(e) => set('latitude', e.target.value)} disabled={busy} />
        <Input label="Longitude (optional)" inputMode="decimal" placeholder="11.076700" value={draft.longitude} onChange={(e) => set('longitude', e.target.value)} disabled={busy} />
      </div>
      <div className="mb-3">
        <Input label="Which roof? (optional)" placeholder="e.g. Main house, detached garage" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} disabled={busy} />
      </div>

      {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" type="button" disabled={busy || picked.length >= MAX_PV_PHOTOS} onClick={() => inputRef.current?.click()}>
          {picked.length ? 'Add image' : 'Choose images'}
        </Button>
        <Button size="sm" type="button" disabled={!picked.length || busy} onClick={run}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Plane size={16} aria-hidden="true" />}
          {phase === 'uploading' ? 'Uploading…' : phase === 'analyzing' ? 'Analyzing…' : 'Analyze roof'}
        </Button>
      </div>
      <p className="mt-2 text-[11px] text-text-secondary">
        Source, date and position are what you enter here and are not verified by Vireek. Tags are possible indicators from above, not an inspection result.
      </p>
    </div>
  );
}
