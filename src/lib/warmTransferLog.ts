import { supabase } from '@/lib/supabase';

export const WARM_TRANSFER_SOURCES = [
  'on_call_rotation', 'legacy_schedule', 'emergency_rule', 'human_request_rule', 'profile_escalation', 'forwarding_number',
] as const;
export const WARM_TRANSFER_MODES = ['cold', 'warm_message'] as const;
export const WARM_TRANSFER_STATUSES = ['planned', 'connected', 'no_answer', 'busy', 'failed', 'unconfirmed'] as const;
export const WARM_TRANSFER_INITIATORS = ['ai', 'operator'] as const;

export type WarmTransferSource = (typeof WARM_TRANSFER_SOURCES)[number];
export type WarmTransferMode = (typeof WARM_TRANSFER_MODES)[number];
export type WarmTransferStatus = (typeof WARM_TRANSFER_STATUSES)[number];
export type WarmTransferInitiator = (typeof WARM_TRANSFER_INITIATORS)[number];

export interface WarmTransferAttempt {
  id: string;
  created_at: string;
  source: WarmTransferSource;
  transfer_mode: WarmTransferMode;
  status: WarmTransferStatus;
  shadow: boolean;
  initiated_by: WarmTransferInitiator;
  destination_last4: string | null;
}

/** Same colour tokens as the escalation status badges on the On-Call page. The label always carries the meaning. */
export const WARM_TRANSFER_STATUS_COLORS: Record<WarmTransferStatus, string> = {
  planned: 'bg-warning-subtle text-warning',
  connected: 'bg-success-subtle text-success',
  no_answer: 'bg-error-500/10 text-error-500',
  busy: 'bg-error-500/10 text-error-500',
  failed: 'bg-error-500/10 text-error-500',
  unconfirmed: 'bg-bg-tertiary text-text-secondary',
};

/** RLS limits the rows to the caller's account. */
export async function fetchWarmTransferAttempts(limit = 20): Promise<WarmTransferAttempt[]> {
  const { data, error } = await supabase
    .from('warm_transfer_attempts')
    .select('id, created_at, source, transfer_mode, status, shadow, initiated_by, destination_last4')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WarmTransferAttempt[];
}
