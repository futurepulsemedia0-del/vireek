// supabase/functions/_shared/sidecar/auth.ts
//
// Caller authorization for the Sidecar edge functions. Resolution order (all server-side, nothing from the body):
//   JWT -> user -> account owner id -> permission RPC (as the caller) -> [flag + kill switch] -> service client.
// The data-portability export deliberately does NOT depend on the Sidecar flag/kill switch: getting your own data
// out must keep working even if the feature is switched off.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { jsonRes } from './http.ts';

export type Need = 'import' | 'qbo' | 'export';
export type AuthOk = { ok: true; ownerId: string; actorId: string; email: string | null; admin: SupabaseClient };
export type AuthResult = AuthOk | { ok: false; res: Response };

const PERMISSION_RPC: Record<Need, string> = { import: 'can_run_data_imports', qbo: 'can_manage_quickbooks', export: 'can_export_data' };

export async function authorizeSidecar(req: Request, need: Need): Promise<AuthResult> {
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const auth = req.headers.get('Authorization') ?? '';
  if (!url || !anon || !svc) return { ok: false, res: jsonRes({ error: 'server_not_configured' }, 500) };
  if (!auth.startsWith('Bearer ')) return { ok: false, res: jsonRes({ error: 'unauthorized' }, 401) };
  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error } = await caller.auth.getUser();
  if (error || !u.user) return { ok: false, res: jsonRes({ error: 'unauthorized' }, 401) };
  const [{ data: ownerId }, { data: allowed }] = await Promise.all([caller.rpc('get_account_owner_id'), caller.rpc(PERMISSION_RPC[need])]);
  if (typeof ownerId !== 'string' || allowed !== true) return { ok: false, res: jsonRes({ error: 'forbidden' }, 403) };
  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });
  if (need !== 'export') {
    const { data: on } = await admin.rpc('sidecar_enabled_for', { p_owner: ownerId });
    if (on !== true) return { ok: false, res: jsonRes({ error: 'sidecar_disabled' }, 403) };
  }
  return { ok: true, ownerId, actorId: u.user.id, email: u.user.email ?? null, admin };
}

/** Append-only audit event. Returns false on failure so destructive actions can refuse to proceed unaudited. details = ids/counts only. */
export async function audit(admin: SupabaseClient, ownerId: string, actorId: string | null, event: string, subject: string | null, details: Record<string, unknown> = {}): Promise<boolean> {
  const { error } = await admin.from('sidecar_audit_events').insert({ user_id: ownerId, actor_id: actorId, event, subject, details });
  if (error) console.error('sidecar audit failed', event, error.code);
  return !error;
}
