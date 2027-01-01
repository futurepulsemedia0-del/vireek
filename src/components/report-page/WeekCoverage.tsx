import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { DAYS, SCHEDULES, WEEK_HOURS, isOpen, openHours, type Schedule } from './weekCoverage';

export function WeekCoverage() {
  const [schedule, setSchedule] = useState<Schedule>(SCHEDULES[0]);
  const open = openHours(schedule);
  const closed = WEEK_HOURS - open;

  return (
    <div className="border-t-2 border-text-primary pt-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h2 className="max-w-2xl text-balance text-display-lg text-text-primary" aria-live="polite">
          The phone can ring {WEEK_HOURS} hours a week. Your office covers {open}.
        </h2>
        <div role="group" aria-label="Opening hours" className="flex flex-wrap gap-2">
          {SCHEDULES.map((s) => (
            <Button
              key={s.id}
              type="button"
              variant={s.id === schedule.id ? 'primary' : 'secondary'}
              aria-pressed={s.id === schedule.id}
              onClick={() => setSchedule(s)}
            >
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      <div
        role="img"
        aria-label={`Week grid: ${open} hours inside opening time, ${closed} hours outside`}
        className="mt-10 flex flex-col gap-1"
      >
        {DAYS.map((day, d) => (
          <div key={day} className="flex items-center gap-0.5 sm:gap-1">
            <span className="w-10 shrink-0 text-sm text-text-secondary">{day}</span>
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                data-open={isOpen(schedule, d, hour)}
                className={`h-5 flex-1 rounded-sm transition-colors motion-reduce:transition-none sm:h-9 ${
                  isOpen(schedule, d, hour) ? 'bg-bg-tertiary' : 'bg-accent'
                }`}
              />
            ))}
          </div>
        ))}
        <div className="flex justify-between ps-10 text-sm text-text-secondary">
          <span>Midnight</span>
          <span>6 am</span>
          <span>Noon</span>
          <span>6 pm</span>
          <span>Midnight</span>
        </div>
      </div>

      <p className="mt-7 text-lg text-text-secondary">
        <strong className="text-text-primary">{closed} hours</strong> fall outside opening time. The report
        measures what happens to calls in them.
      </p>
    </div>
  );
}
