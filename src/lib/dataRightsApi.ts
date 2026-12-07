import { supabase } from '@/lib/supabase';
import { parseDataRights, parseSummary, type DataRightsSummary, type DataRightsView } from '@/lib/dataRights';

// Read-only staff RPCs. Each re-checks staff on the server and writes an audit_log row for the account that was viewed.
const fail = (error: { message: string; code?: string }): never => {
  throw Object.assign(new Error(error.message), { code: error.code });
};

export async function fetchAccountDataRights(q: { accountId?: string; email?: string }): Promise<DataRightsView> {
  const { data, error } = await supabase.rpc('staff_account_data_rights', { p_account_id: q.accountId ?? null, p_email: q.email ?? null });
  if (error) fail(error);
  const view = parseDataRights(data);
  if (!view) throw new Error('unrecognised response');
  return view;
}

export async function fetchDataRightsSummary(): Promise<DataRightsSummary> {
  const { data, error } = await supabase.rpc('staff_data_rights_summary');
  if (error) fail(error);
  const s = parseSummary(data);
  if (!s) throw new Error('unrecognised response');
  return s;
}
