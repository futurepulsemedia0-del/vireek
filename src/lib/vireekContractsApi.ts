// Vireek contract lifecycle: browser data access. Supabase RLS (staff only) does the scoping; the database re-checks
// every constraint. No contract text is read here: the PDF is only hashed and uploaded.
import { supabase } from '@/lib/supabase';
import {
  BUCKET, UPLOAD_MESSAGES, buildStoragePath, bytesToHex, draftToPayload, safeFileName, todayUtc, validateUpload,
  type ContractDraft, type ContractRow, type LinkDraft, type LinkRow, type VersionRow,
} from '@/lib/vireekContracts';

const OVERVIEW_COLUMNS =
  'id,contract_type,title,customer_name,customer_account_id,vireek_party,parent_contract_id,status,effective_on,term_end_on,' +
  'auto_renew,renewal_term_months,notice_days,reminder_lead_days,terminated_on,owner,notes,updated_at,' +
  'latest_version_no,latest_signed_on,version_count,link_count';
const VERSION_COLUMNS = 'id,contract_id,version_no,version_label,change_note,signed_on,storage_path,file_name,size_bytes,sha256,created_at';
const LINK_COLUMNS = 'id,contract_id,commitment_ref,commitment_label,obligation_kind,source_clause,notes,created_at';

export async function fetchContracts(): Promise<ContractRow[]> {
  const { data, error } = await supabase.from('vireek_contract_overview_v').select(OVERVIEW_COLUMNS).order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ContractRow[];
}

/** Creates (draft.id === null) or updates one agreement. Validate the draft first. */
export async function saveContract(d: ContractDraft): Promise<void> {
  const payload = draftToPayload(d);
  const { error } = d.id === null
    ? await supabase.from('vireek_contracts').insert(payload)
    : await supabase.from('vireek_contracts').update(payload).eq('id', d.id);
  if (error) throw new Error(error.message);
}

export async function fetchVersions(contractId: string): Promise<VersionRow[]> {
  const { data, error } = await supabase
    .from('vireek_contract_versions').select(VERSION_COLUMNS).eq('contract_id', contractId).order('version_no', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as VersionRow[];
}

export interface UploadInput {
  contractId: string;
  file: File;
  signedOn: string;
  label: string;
  note: string;
}

/**
 * Uploads a signed PDF and registers it as the next version.
 * Safe to retry: the same file (sha256) for the same contract returns the existing version, and the redundant
 * upload is removed. If registering fails, the orphan upload is removed (best effort).
 */
export async function uploadVersion(i: UploadInput): Promise<{ version: VersionRow; duplicate: boolean }> {
  const head = new Uint8Array(await i.file.slice(0, 5).arrayBuffer());
  const code = validateUpload({ name: i.file.name, size: i.file.size, type: i.file.type }, head, i.signedOn, todayUtc());
  if (code) throw new Error(UPLOAD_MESSAGES[code]);

  const sha256 = bytesToHex(await crypto.subtle.digest('SHA-256', await i.file.arrayBuffer()));
  const path = buildStoragePath(i.contractId, crypto.randomUUID());
  const storage = supabase.storage.from(BUCKET);

  const up = await storage.upload(path, i.file, { contentType: 'application/pdf', upsert: false });
  if (up.error) throw new Error(up.error.message);

  const { data, error } = await supabase.rpc('vireek_contract_add_version', {
    p_contract_id: i.contractId,
    p_storage_path: path,
    p_file_name: safeFileName(i.file.name),
    p_size_bytes: i.file.size,
    p_sha256: sha256,
    p_signed_on: i.signedOn,
    p_label: i.label.trim() || null,
    p_note: i.note.trim() || null,
  });
  if (error || !data) {
    await storage.remove([path]); // allowed only for an unreferenced object; failure here is harmless
    throw new Error(error?.message ?? 'Could not register the upload.');
  }
  const version = data as unknown as VersionRow;
  const duplicate = version.storage_path !== path;
  if (duplicate) await storage.remove([path]);
  return { version, duplicate };
}

/** Short-lived (60 s) signed link to one stored PDF. The bucket is private. */
export async function signedPdfUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 60);
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'Could not create a download link.');
  return data.signedUrl;
}

export async function fetchLinks(contractId: string): Promise<LinkRow[]> {
  const { data, error } = await supabase
    .from('vireek_contract_commitment_links').select(LINK_COLUMNS).eq('contract_id', contractId).order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as LinkRow[];
}

export async function addLink(contractId: string, d: LinkDraft): Promise<void> {
  const { error } = await supabase.from('vireek_contract_commitment_links').insert({
    contract_id: contractId,
    commitment_ref: d.commitment_ref.trim(),
    commitment_label: d.commitment_label.trim(),
    obligation_kind: d.obligation_kind,
    source_clause: d.source_clause.trim() || null,
    notes: d.notes.trim() || null,
  });
  if (error) throw new Error(error.code === '23505' ? 'This commitment is already linked to the contract.' : error.message);
}

export async function removeLink(linkId: string): Promise<void> {
  const { error } = await supabase.from('vireek_contract_commitment_links').delete().eq('id', linkId);
  if (error) throw new Error(error.message);
}
