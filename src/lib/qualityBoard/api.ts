import { supabase } from '@/lib/supabase';
import type { Data, Entry, Kind } from './model';
import { TEMPLATE } from './template';

const table = () => supabase.from('quality_board_entries');
function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function listEntries(): Promise<Entry[]> {
  const { data, error } = await table().select('id,kind,ref,data').order('created_at').order('ref').limit(1000);
  check(error);
  return (data ?? []) as Entry[];
}
export async function saveEntry(kind: Kind, data: Data, id?: string) {
  const { error } = id ? await table().update({ data }).eq('id', id) : await table().insert({ kind, data });
  check(error);
}
export async function deleteEntry(id: string) {
  const { error } = await table().delete().eq('id', id);
  check(error);
}
/** Idempotent: (owner, kind, ref) is unique, so a second click or tab adds nothing. */
export async function loadTemplate(fa: boolean) {
  const rows = TEMPLATE.map(([domain, priority, en, faTitle], i) => ({
    kind: 'score',
    ref: `c${String(i + 1).padStart(2, '0')}`,
    data: { domain, priority, title: fa ? faTitle : en, status: 'NOTRUN', evidence: '' },
  }));
  const { error } = await table().upsert(rows, { onConflict: 'account_owner_id,kind,ref', ignoreDuplicates: true });
  check(error);
}
