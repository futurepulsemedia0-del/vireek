// src/lib/sidecar/advisory.ts
//
// Advisory Approval-to-Cash for EXTERNAL invoices. Vireek cannot block another system's Send button, so the
// shared Task A rules (evaluateInvoiceGate) are reused unchanged and their output is re-labelled: a rule that
// would BLOCK inside Vireek becomes "likely to be rejected"; a rule that would WARN becomes "caution". The
// result never claims to stop anything (`canBlock: false`).
//
// Unknown is not "missing": an external system usually cannot tell us about completion proof or approval, so
// those inputs are tri-state and an unknown one produces an `unverifiable` checklist line, never a finding.

import { evaluateInvoiceGate, type GateCode, type GatePolicy } from '../approvalToCash/logic.ts';

export type { GatePolicy };
export type AdvisoryPhase = 'before_send' | 'after_send';
export type AdvisoryLevel = 'likely_rejection' | 'caution';

export interface ExternalInvoiceFacts {
  totalCents: number;
  status: 'draft' | 'sent' | 'paid' | 'partial' | 'void' | 'unknown';
  poNumber: string | null;
  /** null = the source system does not expose it */
  approvalStatus: 'not_required' | 'pending' | 'approved' | 'rejected' | null;
  hasCompletionProof: boolean | null;
  notToExceedCents: number | null;
  /** totals of OTHER live external invoices already billed against the same PO / work order */
  otherInvoicedCents: number;
}

export interface AdvisoryFinding {
  code: GateCode;
  level: AdvisoryLevel;
  message: string;
}
export type ChecklistState = 'ok' | 'missing' | 'unverifiable';
export interface ChecklistItem {
  code: GateCode;
  state: ChecklistState;
}
export interface AdvisoryResult {
  mode: 'advisory';
  canBlock: false;
  phase: AdvisoryPhase;
  /** true when at least one rule that would block in Vireek is unmet */
  likelyRejected: boolean;
  findings: AdvisoryFinding[];
  checklist: ChecklistItem[];
}

const blank = (s: string | null): boolean => s === null || s.trim() === '';

export function evaluateExternalInvoiceAdvisory(facts: ExternalInvoiceFacts, policy: GatePolicy): AdvisoryResult {
  const hasWorkOrderContext = !blank(facts.poNumber) || facts.approvalStatus !== null || facts.notToExceedCents !== null;
  const gate = evaluateInvoiceGate({
    invoiceTotalCents: facts.totalCents,
    policy,
    // Unknown completion proof must not manufacture a finding: evaluate as "has proof" and report it as unverifiable below.
    hasCompletionProof: facts.hasCompletionProof ?? true,
    workOrder: hasWorkOrderContext
      ? { approvalStatus: facts.approvalStatus ?? 'not_required', poNumber: facts.poNumber, notToExceedCents: facts.notToExceedCents, otherInvoicedCents: facts.otherInvoicedCents }
      : null,
  });

  const findings: AdvisoryFinding[] = gate.findings.map((f) => ({ code: f.code, level: f.severity === 'block' ? 'likely_rejection' : 'caution', message: f.message }));
  const has = (c: GateCode) => findings.some((f) => f.code === c);
  const checklist: ChecklistItem[] = [
    { code: 'MISSING_PO', state: has('MISSING_PO') ? 'missing' : 'ok' },
    { code: 'WO_NOT_APPROVED', state: facts.approvalStatus === null ? 'unverifiable' : has('WO_NOT_APPROVED') ? 'missing' : 'ok' },
    { code: 'OVER_APPROVED_AMOUNT', state: facts.notToExceedCents === null ? 'unverifiable' : has('OVER_APPROVED_AMOUNT') ? 'missing' : 'ok' },
    { code: 'MISSING_COMPLETION_PROOF', state: facts.hasCompletionProof === null ? 'unverifiable' : has('MISSING_COMPLETION_PROOF') ? 'missing' : 'ok' },
  ];
  return {
    mode: 'advisory',
    canBlock: false,
    phase: facts.status === 'draft' ? 'before_send' : 'after_send',
    likelyRejected: findings.some((f) => f.level === 'likely_rejection'),
    findings,
    checklist,
  };
}
