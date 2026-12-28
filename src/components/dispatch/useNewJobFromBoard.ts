import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';

/** Opens the Jobs page's own create form with the technician and start time filled in. */
export function useNewJobFromBoard(day: string, hourPx: number) {
  const navigate = useNavigate();
  const open = (technicianId: string, minutes: number) => {
    const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    navigate('/dashboard/jobs', {
      state: { prefill: { customer_name: '', technician_id: technicianId, scheduled_local: `${day}T${clock}` } },
    });
  };

  /** Double-click on an empty part of a lane; the position gives the time, in 15-minute steps. */
  const fromClick = (technicianId: string | null, firstHour: number) => (e: MouseEvent<HTMLElement>) => {
    if (!technicianId || (e.target as HTMLElement).closest('button')) return;
    const offset = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const minutes = firstHour * 60 + Math.floor((offset / hourPx) * 4) * 15;
    open(technicianId, Math.min(Math.max(minutes, 0), 23 * 60 + 45));
  };

  return { open, fromClick };
}
