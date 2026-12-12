// supabase/functions/_shared/first-call/store.ts
// Service-role data access for first-call-start. Every owner-facing read is filtered by the account owner id.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import type { Claim, NotifyRow, OwnedSession, SessionRow, Store } from './handler.ts';
import { LIMITS } from './logic.ts';

const SESSION_COLS =
  'id,channel,status,failure_code,phone_calling_code,phone_last4,notify_when_ready,signup_at,requested_at,ringing_at,answered_at,first_transcript_at,booking_at,completed_at,call_id,job_id';
const TABLE = 'first_call_sessions';

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function supabaseStore(admin: SupabaseClient): Store {
  return {
    async ownerCreatedAt(ownerId) {
      const row = must(await admin.from('profiles').select('created_at').eq('id', ownerId).maybeSingle());
      return (row as { created_at: string | null } | null)?.created_at ?? null;
    },
    async assistant(ownerId) {
      const bp = must(await admin.from('business_profile')
        .select('vapi_assistant_id,vapi_phone_number_id,assistant_name,primary_industry').eq('user_id', ownerId).maybeSingle()) as
        { vapi_assistant_id: string | null; vapi_phone_number_id: string | null; assistant_name: string | null; primary_industry: string | null } | null;
      if (!bp?.vapi_assistant_id || !bp.vapi_phone_number_id) return null;
      const p = must(await admin.from('profiles').select('company_name').eq('id', ownerId).maybeSingle()) as { company_name: string | null } | null;
      return { assistantId: bp.vapi_assistant_id, phoneNumberId: bp.vapi_phone_number_id, assistantName: bp.assistant_name,
        industry: bp.primary_industry, company: p?.company_name ?? null };
    },
    async expireStale(ownerId) {
      must(await admin.rpc('fcs_expire_stale', { p_owner: ownerId }));
    },
    async claim(i) {
      return must(await admin.rpc('fcs_claim_dial', {
        p_owner: i.ownerId, p_dest_hash: i.destHash, p_calling_code: i.callingCode, p_last4: i.last4, p_signup_at: i.signupAt,
        p_per_hour: LIMITS.perHour, p_per_day: LIMITS.perDay, p_per_dest_day: LIMITS.perDestinationDay,
      })) as Claim;
    },
    async get(id) {
      return must(await admin.from(TABLE).select(SESSION_COLS).eq('id', id).maybeSingle()) as SessionRow | null;
    },
    async findOwned(id, ownerId) {
      return must(await admin.from(TABLE).select('id,channel,status,answered_at,vapi_call_id,ringing_at,updated_at')
        .eq('id', id).eq('user_id', ownerId).maybeSingle()) as OwnedSession | null;
    },
    async findWaiting(ownerId) {
      const row = must(await admin.from(TABLE).select('id').eq('user_id', ownerId).eq('status', 'waiting_for_number')
        .order('requested_at', { ascending: false }).limit(1).maybeSingle()) as { id: string } | null;
      return row?.id ?? null;
    },
    async countBrowserSince(ownerId, iso) {
      const res = await admin.from(TABLE).select('id', { count: 'exact', head: true })
        .eq('user_id', ownerId).eq('channel', 'browser').gte('requested_at', iso);
      if (res.error) throw new Error(res.error.message);
      return res.count ?? 0;
    },
    async insert(row) {
      return must(await admin.from(TABLE).insert(row).select(SESSION_COLS).single()) as SessionRow;
    },
    async update(id, patch, onlyStatuses) {
      let q = admin.from(TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (onlyStatuses) q = q.in('status', onlyStatuses);
      return must(await q.select(SESSION_COLS).maybeSingle()) as SessionRow | null;
    },
    async listNotify(limit) {
      return (must(await admin.from(TABLE).select('id,user_id,notify_phone_e164,notify_attempts')
        .eq('status', 'waiting_for_number').eq('notify_when_ready', true).not('notify_phone_e164', 'is', null)
        .is('notified_at', null).order('requested_at', { ascending: true }).limit(limit)) ?? []) as NotifyRow[];
    },
    async claimNotify(id, attempts) {
      const rows = must(await admin.from(TABLE)
        .update({ notified_at: new Date().toISOString(), notify_attempts: attempts, updated_at: new Date().toISOString() })
        .eq('id', id).is('notified_at', null).select('id')) as { id: string }[] | null;
      return !!rows?.length;
    },
  };
}
