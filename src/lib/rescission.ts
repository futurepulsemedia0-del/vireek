/**
 * Right to cancel — client data layer. Reads use RLS (account-owner scoped); every write is a SECURITY DEFINER RPC
 * or the `rescission` edge function (supabase/migrations/20290312000000_right_to_cancel.sql). The pure rules live in
 * supabase/functions/_shared/rescission/windowLogic.ts and are shared with the server. NOT LEGAL ADVICE.
 */
import { supabase } from '@/lib/supabase';
import type { UserPermissions } from '@/contexts/AuthContext';
import {
  displayState, hoursRemaining, isWorkBlocked,
  type CancelMethod, type DisplayState, type NoticeMethod, type WindowStatus,
} from '../../supabase/functions/_shared/rescission/windowLogic';

export { displayState, hoursRemaining, isWorkBlocked };
export type { CancelMethod, DisplayState, NoticeMethod, WindowStatus };
export { NOTICE_METHODS, CANCEL_METHODS, NOTICE_PLACEHOLDERS, renderNoticeText } from '../../supabase/functions/_shared/rescission/windowLogic';

export class RescissionError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.name = 'RescissionError';
    this.code = code;
  }
}

export interface RescissionWindow {
  id: string;
  customer_id: string | null;
  job_id: string | null;
  generated_document_id: string | null;
  jurisdiction: string;
  sale_location: string;
  signed_at: string;
  timezone: string;
  window_days: number;
  deadline_date: string;
  closes_at: string;
  work_hold: boolean;
  status: WindowStatus;
  notice_source: 'platform_text' | 'owner_supplied' | null;
  notice_delivered_at: string | null;
  notice_late: boolean;
  cancelled_at: string | null;
  cancellation_sent_at: string | null;
  cancellation_method: CancelMethod | null;
  late_request_at: string | null;
  created_at: string;
}

export interface NoticeText {
  id: string;
  jurisdiction: string;
  locale: string;
  version: number;
  title: string;
  body_template: string;
  copies_required: number;
}

export interface NoticeDelivery {
  id: string;
  method: NoticeMethod;
  copies_given: number;
  copies_required: number;
  complete: boolean;
  delivered_at: string;
  recipient_acknowledged: boolean;
}

export function canManageRescission(isOwner: boolean, permissions: Pick<UserPermissions, 'can_edit_business_profile'>): boolean {
  return isOwner || permissions.can_edit_business_profile === true;
}

/** Database / edge error codes -> i18n keys under `errors.` */
export function rescissionErrorKey(raw: string | null | undefined): string {
  const m = /RESCISSION_([A-Z_]+)/.exec(raw ?? '');
  const known = new Set([
    'FORBIDDEN', 'WINDOW_NOT_FOUND', 'WINDOW_FINAL', 'DATE_IN_FUTURE', 'BAD_METHOD', 'BAD_COPIES', 'NOTICE_TEXT_INVALID',
    'RENDERED_TEXT_INVALID', 'FORM_LABEL_REQUIRED', 'NOTE_TOO_LONG', 'RULE_UNRESOLVED', 'BAD_SOURCE',
  ]);
  return m && known.has(m[1]!) ? `errors.${m[1]}` : 'errors.generic';
}

function fail(error: { message?: string } | null): never {
  throw new RescissionError(rescissionErrorKey(error?.message));
}

export async function listWindows(): Promise<RescissionWindow[]> {
  const { data, error } = await supabase
    .from('contract_rescission_windows')
    .select('id, customer_id, job_id, generated_document_id, jurisdiction, sale_location, signed_at, timezone, window_days, deadline_date, closes_at, work_hold, status, notice_source, notice_delivered_at, notice_late, cancelled_at, cancellation_sent_at, cancellation_method, late_request_at, created_at')
    .order('closes_at', { ascending: true })
    .limit(500);
  if (error) fail(error);
  return (data ?? []) as RescissionWindow[];
}

export async function listDeliveries(windowId: string): Promise<NoticeDelivery[]> {
  const { data, error } = await supabase
    .from('rescission_notice_deliveries')
    .select('id, method, copies_given, copies_required, complete, delivered_at, recipient_acknowledged')
    .eq('window_id', windowId)
    .order('delivered_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as NoticeDelivery[];
}

export async function fetchNoticeText(jurisdiction: string, locale: string): Promise<NoticeText | null> {
  const { data, error } = await supabase.rpc('rescission_notice_for', { p_jurisdiction: jurisdiction, p_locale: locale });
  if (error) fail(error);
  const row = data as NoticeText | null;
  return row && row.id ? row : null;
}

export interface RecordNoticeInput {
  windowId: string;
  method: NoticeMethod;
  copies: number;
  deliveredAt: string | null;
  acknowledged: boolean;
  ackRef: string | null;
  source: 'platform_text' | 'owner_supplied';
  noticeTextId: string | null;
  renderedText: string | null;
  formLabel: string | null;
  note: string | null;
}

export async function recordNotice(i: RecordNoticeInput): Promise<{ recorded: boolean; complete: boolean; status: WindowStatus }> {
  const { data, error } = await supabase.rpc('rescission_record_notice', {
    p_window: i.windowId, p_method: i.method, p_copies: i.copies, p_delivered_at: i.deliveredAt, p_acknowledged: i.acknowledged,
    p_ack_ref: i.ackRef, p_notice_source: i.source, p_notice_text_id: i.noticeTextId, p_rendered_text: i.renderedText,
    p_form_label: i.formLabel, p_note: i.note,
  });
  if (error) fail(error);
  return data as { recorded: boolean; complete: boolean; status: WindowStatus };
}

export async function recordCancellation(windowId: string, sentAt: string, method: CancelMethod, note: string | null): Promise<{ result: 'cancelled' | 'late_recorded' | 'already_cancelled' | 'not_applicable'; timely: boolean }> {
  const { data, error } = await supabase.rpc('rescission_record_cancellation', { p_window: windowId, p_sent_at: sentAt, p_method: method, p_note: note });
  if (error) fail(error);
  return data as { result: 'cancelled' | 'late_recorded' | 'already_cancelled' | 'not_applicable'; timely: boolean };
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('rescission', { body });
  if (error) {
    let code = error.message;
    try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? code; } catch { /* keep message */ }
    throw new RescissionError(rescissionErrorKey(code));
  }
  return data as T;
}

export const issueCancelLink = (windowId: string) => invoke<{ token: string; expiresAt: string }>({ action: 'issue_link', windowId });

export interface OpenWindowInput {
  customerId?: string | null; jobId?: string | null; documentId?: string | null;
  saleLocation: 'customer_home' | 'business_premises' | 'phone' | 'online' | 'other';
  signedAt?: string; totalCents?: number; isEmergencyRepair?: boolean; emergencyWaiverSigned?: boolean;
}
export const openWindow = (i: OpenWindowInput) => invoke<{ applies: boolean; windowId?: string; deadlineDate?: string; created?: boolean; assumptions?: string[] }>({ action: 'open', ...i });

// ---- public (customer) side: no session, token only -------------------------------------------
export interface PublicView {
  valid: boolean; reason?: string; business_name?: string | null; status?: WindowStatus; deadline_date?: string;
  closes_at?: string; timezone?: string; already_cancelled?: boolean;
}
export async function publicView(token: string): Promise<PublicView> {
  const { data, error } = await supabase.functions.invoke('rescission', { body: { action: 'public_view', token } });
  if (error) return { valid: false, reason: 'unavailable' };
  return data as PublicView;
}
export async function publicCancel(token: string): Promise<'cancelled' | 'late_recorded' | 'already_cancelled' | 'not_applicable' | 'expired' | 'invalid' | 'error'> {
  const { data, error } = await supabase.functions.invoke('rescission', { body: { action: 'public_cancel', token } });
  if (error) return 'error';
  return ((data as { result?: string })?.result ?? 'error') as 'cancelled';
}
