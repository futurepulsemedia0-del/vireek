/**
 * Data layer for manufacturer claim exports. Reads use RLS (account-owner scoped); writes to the export log and
 * follow-ups go through SECURITY DEFINER RPCs; profiles use RLS policies that require the office role.
 * Migration: supabase/migrations/20290312000100_warranty_manufacturer_exports.sql
 */
import { supabase } from '@/lib/supabase';
import { warrantyErrorMessage } from '@/lib/warrantyClaimRecovery';
import type { ExportColumn, ExportFormat, ExportLayout, ExportProfile, Delimiter } from '@/lib/warrantyManufacturerExport';

export type FollowupKind = 'manufacturer_update' | 'info_requested' | 'info_sent' | 'reminder' | 'note';
export const FOLLOWUP_KIND_LABELS: Record<FollowupKind, string> = {
  manufacturer_update: 'Manufacturer update',
  info_requested: 'Manufacturer asked for more information',
  info_sent: 'We sent more information',
  reminder: 'Reminder to follow up',
  note: 'Note',
};

export interface FollowupRow {
  id: string; claim_id: string; kind: FollowupKind; manufacturer_status: string | null; note: string | null;
  occurred_on: string; follow_up_on: string | null; resolved_at: string | null; created_at: string;
}
export interface ExportLogRow {
  id: string; profile_label: string; format: ExportFormat; file_name: string; row_count: number;
  missing_required: string[]; claim_status: string; created_at: string;
}

const EXTRA_ERRORS: Record<string, string> = {
  PROFILE_NOT_FOUND: 'That export format could not be found.',
  FOLLOWUP_KIND_INVALID: 'Choose what kind of entry this is.',
  FOLLOWUP_EMPTY: 'Enter a status, a note or a follow-up date.',
  FOLLOWUP_DATE_INVALID: 'The follow-up date must be on or after the entry date and within two years.',
  FOLLOWUP_NOT_FOUND: 'That follow-up could not be found.',
  APPEND_ONLY: 'This record cannot be changed. Add a new entry instead.',
  DATE_IN_FUTURE: 'The date cannot be in the future.',
  NOTE_TOO_LONG: 'The text is too long.',
};

export function exportErrorMessage(e: unknown): string {
  const raw = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e ?? '');
  const m = /WARRANTY_([A-Z_]+)/.exec(raw);
  if (m && EXTRA_ERRORS[m[1]!]) return EXTRA_ERRORS[m[1]!]!;
  if (/violates check constraint .*columns_ok/.test(raw)) return 'The column list is not valid. Check the headers and sources.';
  if (/duplicate key value/.test(raw)) return 'A format with that key already exists.';
  return warrantyErrorMessage(raw);
}

/** Reuse of the existing claim packet (warranty_claim_packet RPC): same data the PDF packet and the workflow use. */
export { fetchClaimPacket as fetchPacket } from '@/lib/warrantyClaimRecoveryApi';

interface ProfileRow {
  id: string; key: string; label: string; format: ExportFormat; layout: ExportLayout; columns: ExportColumn[];
  delimiter: Delimiter; include_bom: boolean; manufacturer_match: string[]; spec_reference: string;
}
const toProfile = (r: ProfileRow): ExportProfile => ({
  id: r.id, key: r.key, label: r.label, format: r.format, layout: r.layout, columns: r.columns, delimiter: r.delimiter,
  includeBom: r.include_bom, manufacturerMatch: r.manufacturer_match ?? [], specReference: r.spec_reference, builtin: false,
});

export async function listCustomProfiles(): Promise<ExportProfile[]> {
  const { data, error } = await supabase
    .from('warranty_export_profiles')
    .select('id, key, label, format, layout, columns, delimiter, include_bom, manufacturer_match, spec_reference')
    .eq('active', true).order('label');
  if (error) throw error;
  return ((data ?? []) as ProfileRow[]).map(toProfile);
}

export async function saveProfile(p: ExportProfile): Promise<void> {
  const row = {
    key: p.key, label: p.label.trim(), format: p.format, layout: p.layout,
    columns: p.columns.map((c) => ({ header: c.header.trim(), source: c.source, ...(c.required ? { required: true } : {}) })),
    delimiter: p.delimiter, include_bom: p.includeBom,
    manufacturer_match: p.manufacturerMatch.map((m) => m.trim()).filter(Boolean), spec_reference: (p.specReference ?? '').trim(),
  };
  const q = p.id ? supabase.from('warranty_export_profiles').update(row).eq('id', p.id) : supabase.from('warranty_export_profiles').insert(row);
  const { error } = await q;
  if (error) throw error;
}

export async function deleteProfile(id: string): Promise<void> {
  const { error } = await supabase.from('warranty_export_profiles').delete().eq('id', id);
  if (error) throw error;
}

export async function logExport(i: {
  claimId: string; profile: ExportProfile; fileName: string; sha256: string; rowCount: number; missing: string[];
}): Promise<void> {
  const { error } = await supabase.rpc('warranty_claim_log_export', {
    p_claim: i.claimId, p_profile_key: i.profile.key, p_profile_id: i.profile.id ?? null, p_profile_label: i.profile.label,
    p_format: i.profile.format, p_layout: i.profile.layout, p_file_name: i.fileName, p_sha256: i.sha256, p_row_count: i.rowCount, p_missing: i.missing,
  });
  if (error) throw error;
}

export async function listExports(claimId: string): Promise<ExportLogRow[]> {
  const { data, error } = await supabase
    .from('warranty_claim_exports')
    .select('id, profile_label, format, file_name, row_count, missing_required, claim_status, created_at')
    .eq('claim_id', claimId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as ExportLogRow[];
}

export async function listFollowups(claimId: string): Promise<FollowupRow[]> {
  const { data, error } = await supabase
    .from('warranty_claim_followups')
    .select('id, claim_id, kind, manufacturer_status, note, occurred_on, follow_up_on, resolved_at, created_at')
    .eq('claim_id', claimId).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []) as FollowupRow[];
}

export async function addFollowup(i: { claimId: string; kind: FollowupKind; status: string; note: string; occurredOn: string; followUpOn: string }): Promise<void> {
  const { error } = await supabase.rpc('warranty_claim_add_followup', {
    p_claim: i.claimId, p_kind: i.kind, p_status: i.status || null, p_note: i.note || null,
    p_occurred_on: i.occurredOn || null, p_follow_up_on: i.followUpOn || null,
  });
  if (error) throw error;
}

export async function resolveFollowup(id: string): Promise<void> {
  const { error } = await supabase.rpc('warranty_claim_resolve_followup', { p_id: id });
  if (error) throw error;
}

/** Trigger a browser download of text content; returns after the click so callers can hash the same string. */
export function downloadText(fileName: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
