import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { supabase, type Job, type TeamMember } from '@/lib/supabase';
import { addDays, localIsoDate } from '@/lib/timeOff';
import { TERMINAL_STATUSES, type MovePatch } from '@/lib/scheduleDnd';
import { DraggableJob, DropZone, ScheduleDndProvider } from '@/components/schedule/ScheduleDnd';
import { unavailability, type AvailabilityData } from '@/lib/timeOff';
import { SuggestionsPanel, type FitMaps } from '@/components/dispatch/SuggestionsPanel';
import { QueueStrip, StatusLegend, statusLook } from '@/components/dispatch/boardLook';
import { ResizeHandle } from '@/components/dispatch/ResizeHandle';
import { MobileAgenda } from '@/components/dispatch/MobileAgenda';
import { useNewJobFromBoard } from '@/components/dispatch/useNewJobFromBoard';
import { buildWarnings } from '@/lib/dispatchConstraints';
import type { useScheduleBoard } from '@/hooks/useScheduleBoard';
import { UrgentInsertPanel } from '@/components/dispatch/UrgentInsertPanel';

interface Props {
  onResized: (jobId: string, minutes: number) => void;
  fit: FitMaps;
  availability: AvailabilityData | null;
  jobs: Job[];
  technicians: TeamMember[];
  day: string; // local YYYY-MM-DD
  onDayChange: (day: string) => void;
  board: ReturnType<typeof useScheduleBoard>;
  onApply: (jobId: string, patch: MovePatch, successMessage: string) => Promise<boolean>;
}

const HOUR_PX = 72;
const nameOf = (t: TeamMember) => t.member_name ?? t.member_email;
const startMin = (j: Job) => {
  const d = new Date(j.scheduled_datetime!);
  return d.getHours() * 60 + d.getMinutes();
};
const lengthOf = (j: Job) => j.duration_minutes ?? 60;
const clock = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const overlaps = (a: Job, b: Job) =>
  startMin(a) < startMin(b) + lengthOf(b) && startMin(b) < startMin(a) + lengthOf(a);

export function DispatchTimelineBoard({ onResized, availability, fit, jobs: openJobs, technicians, day, onDayChange, board, onApply }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [time, setTime] = useState('');
  const [now, setNow] = useState(() => new Date());
  const newJob = useNewJobFromBoard(day, HOUR_PX);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // The page loads open work only, so completed jobs for this day are fetched here.
  const [done, setDone] = useState<Job[]>([]);
  useEffect(() => {
    let cancelled = false;
    setDone([]);
    const start = new Date(`${day}T00:00`);
    const end = new Date(`${addDays(day, 1)}T00:00`);
    void supabase
      .from('jobs')
      .select('*')
      .eq('job_status', 'completed')
      .gte('scheduled_datetime', start.toISOString())
      .lt('scheduled_datetime', end.toISOString())
      .then(({ data }) => {
        if (!cancelled && data) setDone(data as Job[]);
      });
    return () => {
      cancelled = true;
    };
  }, [day, openJobs]);
  const jobs = useMemo(() => [...openJobs, ...done.filter((d) => !openJobs.some((o) => o.id === d.id))], [openJobs, done]);

  // Left and right arrows change the day, T returns to today, Escape closes the details.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea, select, [contenteditable], [role="dialog"], [aria-roledescription="draggable"]')) return;
      if (e.key === 'ArrowLeft') onDayChange(addDays(day, -1));
      else if (e.key === 'ArrowRight') onDayChange(addDays(day, 1));
      else if (e.key.toLowerCase() === 't') onDayChange(localIsoDate());
      else if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [day, onDayChange]);

  const dayJobs = useMemo(
    () => jobs.filter((j) => j.scheduled_datetime && localIsoDate(new Date(j.scheduled_datetime)) === day),
    [jobs, day],
  );
  const untimed = jobs.filter((j) => !j.scheduled_datetime);
  const selected = jobs.find((j) => j.id === selectedId) ?? null;

  const conflictIds = useMemo(() => {
    const ids = new Set<string>();
    dayJobs.forEach((a) =>
      dayJobs.forEach((b) => {
        if (a.id !== b.id && a.job_status !== 'completed' && b.job_status !== 'completed' && a.assigned_technician_id && a.assigned_technician_id === b.assigned_technician_id && overlaps(a, b)) {
          ids.add(a.id);
        }
      }),
    );
    return ids;
  }, [dayJobs]);

  useEffect(() => {
    setTime(selected?.scheduled_datetime ? clock(startMin(selected)) : '');
  }, [selected?.id, selected?.scheduled_datetime]); // eslint-disable-line react-hooks/exhaustive-deps

  const from = Math.min(7, ...dayJobs.map((j) => Math.floor(startMin(j) / 60)));
  const to = Math.max(19, ...dayJobs.map((j) => Math.min(24, Math.ceil((startMin(j) + lengthOf(j)) / 60))));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const x = (min: number) => ((min - from * 60) / 60) * HOUR_PX;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow = day === localIsoDate(now) && nowMin >= from * 60 && nowMin <= to * 60;

  const warnings = buildWarnings(dayJobs, availability, day);

  const chip = (j: Job) => (
    <button
      type="button"
      onClick={() => setSelectedId(j.id)}
      aria-pressed={j.id === selectedId}
      className={`focus-ring h-full w-full overflow-hidden rounded-lg border px-2 py-1 text-left text-xs text-text-primary ${
        statusLook(j.job_status, conflictIds.has(j.id), !!warnings[j.id])
      } ${j.id === selectedId ? 'ring-2 ring-accent' : ''}`}
    >
      <span className="block truncate font-semibold">
        {conflictIds.has(j.id) && <AlertTriangle size={11} className="mr-1 inline text-danger" aria-label="Time conflict" />}
        {j.customer_name}
      </span>
      <span className="block truncate text-text-secondary">
        {j.scheduled_datetime ? `${clock(startMin(j))}, ${lengthOf(j)} min` : 'No time set'}
      </span>
    </button>
  );

  const draggable = (j: Job, className: string) => (
    <DraggableJob
      jobId={j.id}
      label={j.customer_name}
      disabled={!board.isDraggable(j)}
      pending={board.moves.isPending(j.id)}
      className={className}
    >
      {chip(j)}
    </DraggableJob>
  );

  const lane = (technicianId: string | null, title: string) => {
    const mine = dayJobs.filter((j) => j.assigned_technician_id === technicianId);
    const loose = untimed.filter((j) => j.assigned_technician_id === technicianId);
    const busy = mine.reduce((sum, j) => sum + lengthOf(j), 0);
    return (
      <div key={technicianId ?? 'none'} className="flex border-t border-border">
        <div className="sticky left-0 z-10 w-36 shrink-0 border-r border-border bg-bg-secondary p-2">
          <p className="truncate text-sm font-medium text-text-primary">{title}</p>
          <p className="text-xs text-text-secondary">{mine.length} jobs, {(busy / 60).toFixed(1)} h</p>
          {technicianId && <button type="button" className="focus-ring text-xs text-accent" onClick={() => newJob.open(technicianId, 9 * 60)}>+ New job</button>}
          {technicianId && availability && <p className="truncate text-xs text-danger">{unavailability(technicianId, day, availability)?.reason}</p>}
        </div>
        <DropZone target={{ kind: 'lane', technicianId }} label={title} className="shrink-0">
          <div className="relative min-h-16" style={{ width: hours.length * HOUR_PX }} onDoubleClick={newJob.fromClick(technicianId, from)}>
            {hours.map((h) => (
              <div key={h} className="absolute inset-y-0 border-l border-border/60" style={{ left: x(h * 60) }} />
            ))}
            {showNow && <div className="absolute inset-y-0 z-[1] w-0.5 bg-danger" style={{ left: x(nowMin) }} />}
            {/* overlapping jobs are stacked so none is hidden */}
            {mine.map((j) => {
              const row = mine.filter((o) => o.id !== j.id && overlaps(o, j) && mine.indexOf(o) < mine.indexOf(j)).length;
              return (
                <div key={j.id} className="relative mt-1 h-14" style={{ marginLeft: x(startMin(j)), width: Math.max(72, (lengthOf(j) / 60) * HOUR_PX), transform: row ? `translateY(${row * 4}px)` : undefined }}>
                  {draggable(j, 'h-full')}
                  {board.isDraggable(j) && <ResizeHandle job={j} jobs={jobs} hourPx={HOUR_PX} onResized={onResized} />}
                </div>
              );
            })}
            {loose.length > 0 && (
              <div className="flex flex-wrap gap-1 p-1">
                {loose.map((j) => <div key={j.id} className="h-12 w-40">{draggable(j, 'h-full')}</div>)}
              </div>
            )}
          </div>
        </DropZone>
      </div>
    );
  };

  const stats = [
    ['Jobs this day', dayJobs.length],
    ['Unassigned', [...dayJobs, ...untimed].filter((j) => !j.assigned_technician_id).length],
    ['Conflicts', conflictIds.size],
  ] as const;
  const nav = 'focus-ring rounded-lg border border-border p-1.5 text-text-secondary hover:text-accent';

  return (
    <section aria-label="Dispatch timeline" className="mb-8 rounded-2xl border border-border bg-bg-secondary p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={nav} aria-label="Previous day" onClick={() => onDayChange(addDays(day, -1))}><ChevronLeft size={16} /></button>
        <input type="date" aria-label="Board day" value={day} onChange={(e) => e.target.value && onDayChange(e.target.value)} className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 py-1 text-sm text-text-primary" />
        <button type="button" className={nav} aria-label="Next day" onClick={() => onDayChange(addDays(day, 1))}><ChevronRight size={16} /></button>
        <button type="button" className={`${nav} px-3 text-sm`} onClick={() => onDayChange(localIsoDate())}>Today</button>
        <dl className="ml-auto flex gap-4 text-xs text-text-secondary">
          {stats.map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-1">
              <dd className={`text-base font-semibold ${label === 'Conflicts' && value ? 'text-danger' : 'text-text-primary'}`}>{value}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
      </div>

      <StatusLegend />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
      <MobileAgenda technicians={technicians} jobs={[...dayJobs, ...untimed]} renderJob={chip} />
      <div className="hidden min-w-0 md:block">
      <ScheduleDndProvider
        plan={board.plan}
        onMove={board.handleMove}
        describeJob={(id) => jobs.find((j) => j.id === id)?.customer_name ?? 'job'}
        renderOverlay={(id) => <div className="w-40 rounded-lg border border-accent bg-bg-secondary p-2 text-xs text-text-primary">{jobs.find((j) => j.id === id)?.customer_name}</div>}
      >
        <QueueStrip jobs={[...dayJobs, ...untimed].filter((j) => !j.assigned_technician_id)} renderJob={(j) => draggable(j, 'h-full')} />
        <div className="overflow-x-auto rounded-xl border border-border">
          <div className="w-max">
            <div className="flex bg-bg-tertiary text-xs text-text-secondary">
              <div className="sticky left-0 z-10 w-36 shrink-0 bg-bg-tertiary p-2">Technician</div>
              {hours.map((h) => <div key={h} className="shrink-0 py-2 pl-1" style={{ width: HOUR_PX }}>{clock(h * 60)}</div>)}
            </div>
            {technicians.map((t) => lane(t.id, nameOf(t)))}
          </div>
        </div>
      </ScheduleDndProvider>
      </div>

      {selected && (
        <div className="self-start rounded-xl border border-border p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-text-primary">{selected.customer_name}</h3>
            <button type="button" className={nav} aria-label="Close details" onClick={() => setSelectedId(null)}><X size={14} /></button>
          </div>
          {board.isDraggable(selected) && <SuggestionsPanel job={selected} jobs={jobs} technicians={technicians} availability={availability} fit={fit} onApply={onApply} />}
          {warnings[selected.id]?.map((w) => <p key={w} className="mt-1 text-xs text-danger">{w}</p>)}
          {board.isDraggable(selected) && <UrgentInsertPanel key={selected.id} job={selected} day={day} jobs={jobs} technicians={technicians.filter((t) => !availability || !unavailability(t.id, day, availability))} board={board} />}
          {board.isDraggable(selected) && !TERMINAL_STATUSES.includes(selected.job_status) && (
            <>
              <div className="mt-2 flex items-center gap-2">
                <input type="time" aria-label="Start time" value={time} onChange={(e) => setTime(e.target.value)} className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 py-1 text-sm text-text-primary" />
                <button
                  type="button"
                  disabled={!time}
                  className="focus-ring rounded-lg border border-accent px-3 py-1 text-sm font-medium text-accent disabled:opacity-50"
                  onClick={() => void onApply(selected.id, { scheduled_datetime: new Date(`${day}T${time}`).toISOString() }, 'Job rescheduled')}
                >
                  Set time on {day}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {technicians.filter((t) => t.id !== selected.assigned_technician_id).map((t) => {
                  const clash = !!selected.scheduled_datetime && dayJobs.some((j) => j.id !== selected.id && j.assigned_technician_id === t.id && dayJobs.includes(selected) && overlaps(j, selected));
                  return (
                    <button key={t.id} type="button" className={`${nav} px-3 text-xs`} onClick={() => void onApply(selected.id, { assigned_technician_id: t.id }, 'Job assigned')}>
                      Assign to {nameOf(t)}{clash && <span className="ml-1 text-danger">(busy)</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
      {!selected && <p className="self-start rounded-xl border border-border p-3 text-xs text-text-secondary">Select a job to see suggested technicians.</p>}
      </div>
    </section>
  );
}
