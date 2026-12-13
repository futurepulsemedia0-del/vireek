// Pure helpers for the live-routing panel (no imports, so they run under node --test as well as vitest).

export type LiveMode = 'off' | 'shadow' | 'enforce';
export const LIVE_MODES: readonly LiveMode[] = ['off', 'shadow', 'enforce'];

export interface DecisionRow {
  id: string;
  vapi_call_id: string;
  mode: 'shadow' | 'enforce';
  config_version: number;
  matched_rule_id: string | null;
  matched_rule_kind: string | null;
  language_key: string | null;
  chosen_kind: 'dial' | 'ai' | 'voicemail';
  applied_source: 'legacy' | 'config' | 'config_no_transfer';
  differs_from_legacy: boolean;
  emergency: boolean;
  human_requested: boolean;
  created_at: string;
}

export interface DecisionSummary {
  total: number;
  differs: number;
  emergencies: number;
  /** Decisions that, if enforced, would have ended without a human although a person was requested. */
  humanRequestedWithoutDial: number;
}

export function parseLiveMode(value: unknown): LiveMode {
  return typeof value === 'string' && (LIVE_MODES as readonly string[]).includes(value) ? (value as LiveMode) : 'off';
}

export function summarizeDecisions(rows: readonly DecisionRow[]): DecisionSummary {
  let differs = 0;
  let emergencies = 0;
  let humanRequestedWithoutDial = 0;
  for (const r of rows) {
    if (r.differs_from_legacy) differs += 1;
    if (r.emergency) emergencies += 1;
    if (r.human_requested && r.chosen_kind !== 'dial') humanRequestedWithoutDial += 1;
  }
  return { total: rows.length, differs, emergencies, humanRequestedWithoutDial };
}
