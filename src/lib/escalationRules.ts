// src/lib/escalationRules.ts
//
// Pure cleaning/validation of business_profile.escalation_rules before they are saved.
//
// Why: the voice backend only ever dials a target that is a valid E.164 number (findEscalationTarget in
// supabase/functions/_shared/voice-hardening/escalation.ts, never a guessed number). The editor used to save
// whatever was typed ("(555) 555-5555"), so a transfer rule could be silently ignored at call time.
// Here every phone target is normalized to E.164 (same libphonenumber-js path as the rest of the app) and
// anything that cannot be normalized blocks the save with a per-rule issue.

import type { CountryCode } from 'libphonenumber-js';
import { normalizePhone } from '@/lib/forms/phone';
import type { BusinessProfileEscalationRule } from '@/lib/supabase';

export const ESCALATION_NOTE_MAX = 120;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]+$/;

export type EscalationRuleIssueCode =
  | 'invalid_phone'
  | 'invalid_email'
  | 'only_transfer_used_for_human_request'
  | 'duplicate_human_transfer';

export interface EscalationRuleIssue {
  ruleId: string;
  code: EscalationRuleIssueCode;
  /** Blocking issues stop the save; the others are shown as hints. */
  blocking: boolean;
}

export function cleanEscalationRules(
  rules: readonly BusinessProfileEscalationRule[],
  country: CountryCode,
): { rules: BusinessProfileEscalationRule[]; issues: EscalationRuleIssue[] } {
  const issues: EscalationRuleIssue[] = [];
  const out: BusinessProfileEscalationRule[] = [];
  let humanTransferSeen = false;

  for (const r of rules) {
    const raw = r.target.trim();
    if (!raw) continue; // an empty target is dropped, as before

    let target = raw;
    if (r.action === 'transfer' || r.action === 'sms') {
      const n = normalizePhone(raw, country);
      if (n) target = n.e164;
      else issues.push({ ruleId: r.id, code: 'invalid_phone', blocking: true });
    } else if (r.action === 'email') {
      if (raw.length > 254 || !EMAIL_RE.test(raw)) issues.push({ ruleId: r.id, code: 'invalid_email', blocking: true });
    }

    if (r.trigger === 'human_request') {
      if (r.action !== 'transfer') {
        issues.push({ ruleId: r.id, code: 'only_transfer_used_for_human_request', blocking: false });
      } else if (humanTransferSeen) {
        issues.push({ ruleId: r.id, code: 'duplicate_human_transfer', blocking: false });
      } else {
        humanTransferSeen = true;
      }
    }

    const note = r.note?.trim().slice(0, ESCALATION_NOTE_MAX);
    out.push({ id: r.id, trigger: r.trigger, action: r.action, target, note: note || undefined });
  }
  return { rules: out, issues };
}

export const hasBlockingIssues = (issues: readonly EscalationRuleIssue[]): boolean => issues.some((i) => i.blocking);

/** Forwarding-number field: empty clears it (existing behaviour); anything else must be a valid number. */
export function normalizeForwardingInput(
  value: string,
  country: CountryCode,
): { ok: true; value: string | null } | { ok: false } {
  const raw = value.trim();
  if (!raw) return { ok: true, value: null };
  const n = normalizePhone(raw, country);
  return n ? { ok: true, value: n.e164 } : { ok: false };
}
