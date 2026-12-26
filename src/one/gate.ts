/**
 * Pure access decision for the staff console. It only decides what to show: the data itself is
 * protected by the database (RLS / RPC checks) and the Edge Functions.
 */
export type GateDecision = 'allow' | 'step-up' | 'enroll' | 'no-access' | 'error';

export interface GateInput {
  currentLevel: string | null;
  nextLevel: string | null;
  isStaff: boolean;
  /** PostgREST error code from reading the caller's profile, if it failed. */
  errorCode?: string | null;
  breakGlass: boolean;
}

export function decideGate({ currentLevel, nextLevel, isStaff, errorCode, breakGlass }: GateInput): GateDecision {
  const aal2 = currentLevel === 'aal2';
  if (nextLevel === 'aal2' && !aal2) return 'step-up';
  // 42501 at AAL1: the optional database AAL2 rule is on and this staff account has no factor yet.
  if (errorCode === '42501' && !aal2) return 'enroll';
  if (errorCode) return 'error';
  if (!isStaff) return 'no-access';
  if (!aal2 && !breakGlass) return 'enroll';
  return 'allow';
}
