import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { supabase, type Job } from '@/lib/supabase';
import { findOverlap } from '@/lib/scheduleDnd';
import { useToast } from '@/contexts/ToastContext';

const STEP = 15;
const MAX = 12 * 60;

interface Props {
  job: Job;
  jobs: Job[];
  hourPx: number;
  onResized: (jobId: string, minutes: number) => void;
}

/** Right-edge handle: drag, or use the arrow keys, to change a job's length in 15-minute steps. */
export function ResizeHandle({ job, jobs, hourPx, onResized }: Props) {
  const current = job.duration_minutes ?? 60;
  const [preview, setPreview] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const originX = useRef(0);
  const { toast } = useToast();
  const clamp = (m: number) => Math.min(MAX, Math.max(STEP, Math.round(m / STEP) * STEP));

  const save = async (minutes: number) => {
    setPreview(null);
    if (minutes === current || !job.scheduled_datetime) return;
    const clash = findOverlap(jobs, { id: job.id, duration_minutes: minutes }, job.assigned_technician_id, job.scheduled_datetime);
    if (clash) return toast(`That length overlaps ${clash.customer_name}.`, 'error');
    setSaving(true);
    const { data, error } = await supabase.from('jobs').update({ duration_minutes: minutes }).eq('id', job.id).select('id');
    setSaving(false);
    // No row back means row-level security refused the change.
    if (error || !data?.length) return toast('Could not change the job length.', 'error');
    onResized(job.id, minutes);
    toast(`Job length is now ${minutes} min.`, 'success');
  };

  const minutesAt = (e: PointerEvent) => clamp(current + ((e.clientX - originX.current) / hourPx) * 60);

  return (
    <>
      {preview !== null && (
        <div className="pointer-events-none absolute inset-y-0 left-0 z-20 rounded-lg border-2 border-dashed border-accent" style={{ width: (preview / 60) * hourPx }}>
          <span className="absolute -top-4 right-0 rounded bg-bg-secondary px-1 text-xs text-text-primary">{preview} min</span>
        </div>
      )}
      <button
        type="button"
        disabled={saving}
        aria-label={`Change length of ${job.customer_name}, now ${current} minutes. Use left and right arrows.`}
        className="focus-ring absolute inset-y-1 right-0 z-20 w-2 cursor-ew-resize touch-none rounded-full bg-accent/40 hover:bg-accent"
        onPointerDown={(e) => {
          originX.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
          setPreview(current);
        }}
        onPointerMove={(e) => preview !== null && setPreview(minutesAt(e))}
        onPointerUp={(e) => preview !== null && void save(minutesAt(e))}
        onPointerCancel={() => setPreview(null)}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          void save(clamp(current + (e.key === 'ArrowRight' ? STEP : -STEP)));
        }}
      />
    </>
  );
}
