/**
 * Account health — pure rules (no React, no network) for /dashboard/account-health.
 *
 * Every signal is measured from real account data by accountHealthApi.ts.
 * `null` means "could not be checked" and is never shown as done or as healthy.
 */

export type SetupStepKey = 'business' | 'hours' | 'area' | 'import' | 'connections' | 'testCall';

export interface AccountSignals {
  hasBusinessBasics: boolean | null;
  openDays: number | null;
  holidayCount: number | null;
  serviceAreaCount: number | null;
  serviceAreaText: string | null | undefined;
  customerCount: number | null;
  completedImports: number | null;
  /** Integrations that need user action. */
  brokenConnections: number | null;
  testCallDone: boolean | null;
}

export type StepState = 'done' | 'todo' | 'unknown';

export interface SetupStep {
  key: SetupStepKey;
  state: StepState;
  minutes: number;
  href: string;
}

const STEP_META: Record<SetupStepKey, { minutes: number; href: string }> = {
  business: { minutes: 3, href: '/dashboard/business-profile' },
  hours: { minutes: 2, href: '/dashboard/business-profile' },
  area: { minutes: 2, href: '/dashboard/business-profile' },
  import: { minutes: 6, href: '/dashboard/account-health?tab=import' },
  connections: { minutes: 2, href: '/dashboard/integrations' },
  testCall: { minutes: 2, href: '/dashboard/calls' },
};

const ORDER: readonly SetupStepKey[] = ['business', 'hours', 'area', 'import', 'connections', 'testCall'];

/** A positive source wins; otherwise any unreadable source makes the answer unknown. */
function anyOf(...parts: (boolean | null)[]): StepState {
  if (parts.some((p) => p === true)) return 'done';
  return parts.some((p) => p === null) ? 'unknown' : 'todo';
}

const gt0 = (n: number | null): boolean | null => (n === null ? null : n > 0);

export function buildSetupSteps(s: AccountSignals): SetupStep[] {
  const state: Record<SetupStepKey, StepState> = {
    business: anyOf(s.hasBusinessBasics),
    hours: anyOf(gt0(s.openDays)),
    area: anyOf(gt0(s.serviceAreaCount), s.serviceAreaText === undefined ? null : !!s.serviceAreaText?.trim()),
    import: anyOf(gt0(s.completedImports), gt0(s.customerCount)),
    connections: s.brokenConnections === null ? 'unknown' : s.brokenConnections === 0 ? 'done' : 'todo',
    testCall: anyOf(s.testCallDone),
  };
  return ORDER.map((key) => ({ key, state: state[key], ...STEP_META[key] }));
}

export function summarizeSetup(steps: readonly SetupStep[]) {
  const done = steps.filter((s) => s.state === 'done').length;
  const next = steps.find((s) => s.state === 'todo') ?? null;
  return {
    total: steps.length,
    done,
    next,
    minutesLeft: steps.filter((s) => s.state === 'todo').reduce((sum, s) => sum + s.minutes, 0),
    unknown: steps.filter((s) => s.state === 'unknown').length,
  };
}

/**
 * The home tab is "guided setup" until the durable steps are done, then "account health".
 * A connection that breaks later is a health problem, not a return to setup.
 */
export function isSetupFinished(steps: readonly SetupStep[]): boolean {
  return steps.filter((s) => s.key !== 'connections').every((s) => s.state === 'done');
}

/** Days with both an opening and a closing time. */
export function countOpenDays(hours: unknown): number {
  if (!hours || typeof hours !== 'object') return 0;
  return Object.values(hours as Record<string, { open?: unknown; close?: unknown } | null>).filter(
    (d) => !!d && typeof d.open === 'string' && !!d.open && typeof d.close === 'string' && !!d.close,
  ).length;
}
