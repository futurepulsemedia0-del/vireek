/** Pure model behind /calculator. Every assumption is exported so the page can show it. */

export type Tool = 'calls' | 'estimates' | 'risk';

export interface Field {
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit: 'count' | 'usd' | 'percent';
}

/** Share of cold estimates assumed winnable with follow-up. Matches the estimate calculator used elsewhere. */
export const ESTIMATE_RECOVERY_RATE = 0.3;

const field = (label: string, min: number, max: number, step: number, initial: number, unit: Field['unit']): Field => ({
  label, min, max, step, initial, unit,
});

export const FIELDS = {
  calls: {
    callsPerWeek: field('Total calls per week', 10, 200, 5, 50, 'count'),
    missedPerWeek: field('Missed calls per week', 1, 100, 1, 10, 'count'),
    jobValue: field('Average job value', 50, 2000, 25, 350, 'usd'),
    closeRate: field('Share of missed callers you would likely close', 5, 80, 5, 30, 'percent'),
  },
  estimates: {
    technicians: field('Technicians on your team', 1, 50, 1, 5, 'count'),
    monthlyEstimates: field('Estimates sent per month', 10, 500, 10, 80, 'count'),
    avgTicket: field('Average ticket value', 200, 10000, 100, 850, 'usd'),
    coldRate: field('Estimates that go cold with no follow-up', 10, 70, 5, 35, 'percent'),
  },
  risk: {
    openEstimates: field('Estimates waiting on a follow-up', 0, 200, 1, 14, 'count'),
    estimateValue: field('Average waiting estimate', 100, 20000, 50, 900, 'usd'),
    overdueInvoices: field('Overdue invoices', 0, 200, 1, 6, 'count'),
    invoiceValue: field('Average overdue invoice', 50, 20000, 50, 550, 'usd'),
  },
} satisfies Record<Tool, Record<string, Field>>;

export type Values<T extends Tool> = Record<keyof (typeof FIELDS)[T], number>;
export type AllValues = { [T in Tool]: Values<T> };

export function clampToField(value: number, f: Field): number {
  if (!Number.isFinite(value)) return f.initial;
  return Math.min(f.max, Math.max(f.min, Math.round(value)));
}

export function initialValues<T extends Tool>(tool: T): Values<T> {
  return Object.fromEntries(Object.entries<Field>(FIELDS[tool]).map(([k, f]) => [k, f.initial])) as Values<T>;
}

/** A business cannot miss more calls than it receives. */
export function normalizeCalls(v: Values<'calls'>): Values<'calls'> {
  return { ...v, missedPerWeek: Math.min(v.missedPerWeek, v.callsPerWeek) };
}

export function missedCallResult(v: Values<'calls'>) {
  const missedPerMonth = (v.missedPerWeek * 52) / 12;
  const jobsPerMonth = missedPerMonth * (v.closeRate / 100);
  const monthly = jobsPerMonth * v.jobValue;
  return { missedPerMonth, jobsPerMonth, monthly, annual: monthly * 12 };
}

export function coldEstimateResult(v: Values<'estimates'>) {
  const coldPerMonth = v.monthlyEstimates * (v.coldRate / 100);
  const jobsPerMonth = coldPerMonth * ESTIMATE_RECOVERY_RATE;
  const monthly = jobsPerMonth * v.avgTicket;
  return { coldPerMonth, jobsPerMonth, monthly, annual: monthly * 12, perTechnician: (monthly * 12) / v.technicians };
}

/** A snapshot of money already earned or quoted, so it is never multiplied into a year. */
export function atRiskResult(v: Values<'risk'>) {
  const estimates = v.openEstimates * v.estimateValue;
  const invoices = v.overdueInvoices * v.invoiceValue;
  return { estimates, invoices, total: estimates + invoices };
}

/** Reads a shared link. Unknown tools and out-of-range or non-numeric values fall back safely. */
export function readQuery(search: string): { tool: Tool; values: AllValues } {
  const params = new URLSearchParams(search);
  const requested = params.get('tool');
  const tool: Tool = requested === 'estimates' || requested === 'risk' ? requested : 'calls';
  const values: AllValues = { calls: initialValues('calls'), estimates: initialValues('estimates'), risk: initialValues('risk') };
  const target = values[tool] as Record<string, number>;
  for (const [key, f] of Object.entries<Field>(FIELDS[tool])) {
    const raw = params.get(key);
    if (raw !== null && raw.trim() !== '') target[key] = clampToField(Number(raw), f);
  }
  values.calls = normalizeCalls(values.calls);
  return { tool, values };
}

export function writeQuery(tool: Tool, values: AllValues): string {
  const params = new URLSearchParams({ tool });
  for (const [key, value] of Object.entries(values[tool])) params.set(key, String(value));
  return `?${params.toString()}`;
}
