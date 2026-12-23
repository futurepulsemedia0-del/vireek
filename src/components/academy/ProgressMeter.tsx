import { LESSONS, totalMinutes } from '@/lib/academyProgress';

export function ProgressMeter({ completed }: { completed: ReadonlySet<string> }) {
  const done = completed.size;
  const left = totalMinutes(LESSONS.filter((lesson) => !completed.has(lesson.id)));
  const summary = left
    ? `${done} of ${LESSONS.length} lessons · ${left} min left`
    : `All ${LESSONS.length} lessons complete`;

  return (
    <div className="w-full sm:w-72">
      <p className="mb-2 font-nav text-sm font-semibold text-text-secondary">{summary}</p>
      <div
        role="progressbar"
        aria-label="Course progress"
        aria-valuemin={0}
        aria-valuemax={LESSONS.length}
        aria-valuenow={done}
        aria-valuetext={summary}
        className="flex gap-1"
      >
        {LESSONS.map((lesson, index) => (
          <span key={lesson.id} className={`h-1.5 flex-1 rounded-full ${index < done ? 'bg-accent-graphic' : 'bg-bg-tertiary'}`} />
        ))}
      </div>
    </div>
  );
}
