/**
 * Account health — data layer. Read-only. Business data is scoped to the ACCOUNT OWNER
 * (RLS enforces access again). Every source is independent: a failure yields `null`
 * ("couldn't check") and never blocks the others.
 */
import { supabase, type Integration } from '@/lib/supabase';
import { countOpenDays, type AccountSignals } from '@/lib/accountHealth';
import { listUnhealthyIntegrations } from '@/lib/integrationRecovery';
import { listImportJobs, type ImportJobRecord } from '@/lib/importWizard';
import { listApiKeys, type ApiKeyRow } from '@/lib/apiKeys';
import { listPasskeys } from '@/lib/passkeys';
import { listOwnSessions } from '@/lib/sessions';

export interface AuditStamp {
  table: string;
  actor: string | null;
  at: string;
}

export interface AccountSnapshot {
  signals: AccountSignals;
  integrations: Integration[] | null;
  broken: Integration[] | null;
  imports: ImportJobRecord[] | null;
  webhooks: { delivered: number; dead: number } | null;
  apiKeys: ApiKeyRow[] | null;
  passkeys: number | null;
  mfa: boolean | null;
  sessions: number | null;
  teamMembers: number | null;
  phoneNumbers: number | null;
  callsLast7Days: number | null;
  changes: AuditStamp[];
}

export interface SnapshotScope {
  ownerId: string;
  /** Owner-only sources (webhooks, numbers, API keys) are skipped for team members. */
  isOwner: boolean;
}

async function safe<T>(task: () => Promise<T>): Promise<T | null> {
  try {
    return await task();
  } catch {
    return null;
  }
}

type Counted = PromiseLike<{ count: number | null; error: unknown }>;

async function count(query: Counted): Promise<number> {
  const { count: n, error } = await query;
  if (error || n === null) throw new Error('count unavailable');
  return n;
}

const head = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true });

interface ProfileRow {
  business_hours: unknown;
  holidays: unknown;
  service_area: string | null;
  services_offered: string[] | null;
  primary_industry: string | null;
  onboarding_wizard_state: { test_call_completed?: boolean } | null;
}

export async function fetchAccountSnapshot({ ownerId, isOwner }: SnapshotScope): Promise<AccountSnapshot> {
  const skip = Promise.resolve(null);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const [profile, integrations, imports, customers, calls, recentCalls, areas, webhooks, apiKeys, passkeys, mfa, sessions, teamMembers, phoneNumbers, changes] =
    await Promise.all([
      safe(async () => {
        const { data, error } = await supabase
          .from('business_profile')
          .select('business_hours,holidays,service_area,services_offered,primary_industry,onboarding_wizard_state')
          .eq('user_id', ownerId)
          .maybeSingle();
        if (error) throw error;
        // Wrapped so "no profile row yet" (a real answer) differs from "could not read".
        return { row: data as ProfileRow | null };
      }),
      safe(async () => {
        const { data, error } = await supabase.from('integrations').select('*').eq('user_id', ownerId);
        if (error) throw error;
        return (data ?? []) as Integration[];
      }),
      safe(() => listImportJobs(ownerId)),
      safe(() => count(head('customers').eq('user_id', ownerId))),
      safe(() => count(head('calls').eq('user_id', ownerId))),
      safe(() => count(head('calls').eq('user_id', ownerId).gte('created_at', weekAgo))),
      safe(() => count(head('service_areas').eq('user_id', ownerId))),
      isOwner
        ? safe(async () => {
            const [delivered, dead] = await Promise.all([
              count(head('webhook_outbox').eq('user_id', ownerId).eq('status', 'delivered')),
              count(head('webhook_outbox').eq('user_id', ownerId).eq('status', 'dead')),
            ]);
            return { delivered, dead };
          })
        : skip,
      isOwner ? safe(listApiKeys) : skip,
      safe(async () => (await listPasskeys()).length),
      safe(async () => {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (error) throw error;
        return data.all.some((f) => f.status === 'verified');
      }),
      safe(async () => (await listOwnSessions()).length),
      // RLS lets a team member read only their own row, so the count is owner-only.
      isOwner ? safe(() => count(head('team_members').eq('account_owner_id', ownerId))) : skip,
      isOwner ? safe(() => count(head('phone_numbers').eq('account_id', ownerId).eq('status', 'active'))) : skip,
      safe(async () => {
        const { data, error } = await supabase
          .from('audit_log')
          .select('target_table,actor_email,created_at')
          .eq('user_id', ownerId)
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) throw error;
        return ((data ?? []) as { target_table: string | null; actor_email: string | null; created_at: string }[])
          .filter((r) => !!r.target_table)
          .map((r) => ({ table: r.target_table as string, actor: r.actor_email, at: r.created_at }));
      }),
    ]);

  const row = profile?.row ?? null;
  const broken = integrations ? listUnhealthyIntegrations(integrations) : null;

  return {
    signals: {
      hasBusinessBasics: profile ? !!(row?.primary_industry || row?.services_offered?.length) : null,
      openDays: profile ? countOpenDays(row?.business_hours) : null,
      holidayCount: profile ? (Array.isArray(row?.holidays) ? row.holidays.length : 0) : null,
      serviceAreaCount: areas,
      serviceAreaText: profile ? (row?.service_area ?? null) : undefined,
      customerCount: customers,
      completedImports: imports ? imports.filter((j) => j.status === 'completed' || j.status === 'completed_with_errors').length : null,
      brokenConnections: broken ? broken.length : null,
      testCallDone: row?.onboarding_wizard_state?.test_call_completed ? true : calls === null || !profile ? null : calls > 0,
    },
    integrations,
    broken,
    imports,
    webhooks,
    apiKeys,
    passkeys,
    mfa,
    sessions,
    teamMembers,
    phoneNumbers,
    callsLast7Days: recentCalls,
    changes: changes ?? [],
  };
}

export const REPLAY_BATCH = 25;

/** Ids of the oldest dead deliveries, capped so one click cannot flood an endpoint. */
export async function fetchDeadDeliveryIds(ownerId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('webhook_outbox')
    .select('id')
    .eq('user_id', ownerId)
    .eq('status', 'dead')
    .order('created_at', { ascending: true })
    .limit(REPLAY_BATCH);
  if (error) throw error;
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}
