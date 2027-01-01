export const SCHEDULES = [
  { id: 'weekdays-8-5', label: 'Weekdays 8–5', days: 5, from: 8, to: 17 },
  { id: 'weekdays-7-7', label: 'Weekdays 7–7', days: 5, from: 7, to: 19 },
  { id: 'six-days-8-5', label: 'Six days 8–5', days: 6, from: 8, to: 17 },
] as const;

export type Schedule = (typeof SCHEDULES)[number];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const WEEK_HOURS = DAYS.length * 24;

export const isOpen = (s: Schedule, day: number, hour: number) =>
  day < s.days && hour >= s.from && hour < s.to;

export const openHours = (s: Schedule) => s.days * (s.to - s.from);
