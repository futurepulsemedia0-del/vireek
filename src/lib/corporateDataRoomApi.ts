/**
 * Corporate data room — data access. Staff only: access is enforced by RLS (is_vireek_staff) on
 * corporate_data_room_items and on the PRIVATE storage bucket; the route is also wrapped in <StaffRoute>.
 * No account scoping: this is Vireek-internal data, not tenant data (no accountOwnerId on purpose).
 */
import { supabase } from '@/lib/supabase';
import {
  BUCKET,
  storagePath,
  validateFile,
  type CorporateItem,
  type EvidenceLink,
  type ItemPatch,
  type PrivateFile,
} from '@/lib/corporateDataRoom';

export type CorporateDrErrorCode = 'forbidden' | 'invalid' | 'file_size' | 'file_type' | 'file_limit' | 'unknown';

export class CorporateDrApiError extends Error {
  constructor(public readonly code: CorporateDrErrorCode) {
    super(code);
    this.name = 'CorporateDrApiError';
  }
}

interface PgError { code?: string; message?: string }

const toError = (e: PgError): CorporateDrApiError =>
  new CorporateDrApiError(e.code === '42501' ? 'forbidden' : e.code === '23514' || e.code === '22023' || e.code === '23505' ? 'invalid' : 'unknown');

const COLUMNS =
  'id, item_key, category, title, hint, weight, status, owner_role, due_on, reviewed_on, file_links, private_files, note, is_custom, updated_at';

export async function fetchItems(): Promise<CorporateItem[]> {
  const { data, error } = await supabase.from('corporate_data_room_items').select(COLUMNS).order('category').order('title').limit(500);
  if (error) throw toError(error);
  return (data as unknown as CorporateItem[]) ?? [];
}

async function patchItem(id: string, patch: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from('corporate_data_room_items').update(patch).eq('id', id).select('id');
  if (error) throw toError(error);
  // RLS filters rows silently: zero rows updated means "not allowed or gone".
  if (!data || data.length === 0) throw new CorporateDrApiError('forbidden');
}

export const updateItem = (id: string, patch: ItemPatch): Promise<void> => patchItem(id, patch);

export const saveLinks = (id: string, links: EvidenceLink[]): Promise<void> => patchItem(id, { file_links: links });

export async function createCustomItem(input: { item_key: string; category: CorporateItem['category']; title: string; weight: 1 | 2 | 3 }): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new CorporateDrApiError('forbidden');
  const { error } = await supabase.from('corporate_data_room_items').insert({ ...input, is_custom: true, created_by: uid });
  if (error) throw toError(error);
}

/**
 * Upload to the PRIVATE bucket, then attach. If attaching fails, the object is removed again so nothing is orphaned.
 * `upsert: false`: an existing object is never overwritten.
 */
export async function attachFile(item: CorporateItem, file: File): Promise<void> {
  const problem = validateFile(file, item.private_files.length + item.file_links.length);
  if (problem) throw new CorporateDrApiError(problem === 'size' ? 'file_size' : problem === 'type' ? 'file_type' : problem === 'limit' ? 'file_limit' : 'invalid');
  const path = storagePath(item.id, Date.now(), file.name);
  const up = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type });
  if (up.error) throw new CorporateDrApiError('forbidden');
  const entry: PrivateFile = { path, name: file.name.slice(0, 200), size_bytes: file.size, mime: file.type };
  try {
    await patchItem(item.id, { private_files: [...item.private_files, entry] });
  } catch (e) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw e;
  }
}

/** Removes the reference first (so the register never points at a missing file), then the object. */
export async function detachFile(item: CorporateItem, path: string): Promise<void> {
  await patchItem(item.id, { private_files: item.private_files.filter((f) => f.path !== path) });
  await supabase.storage.from(BUCKET).remove([path]);
}

/** Audited open: the RPC writes the audit row (and checks the file is attached) before a 60 s signed URL is issued. */
export async function openFile(item: CorporateItem, path: string): Promise<string> {
  const log = await supabase.rpc('corporate_dr_log_file_open', { p_item_id: item.id, p_path: path });
  if (log.error) throw toError(log.error);
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) throw new CorporateDrApiError('forbidden');
  return data.signedUrl;
}
