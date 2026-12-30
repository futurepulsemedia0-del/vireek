import type { UserPermissions } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

/** Same precedence as AuthContext: nothing < member flags < custom role. */
export function effectivePermission(
  key: keyof UserPermissions,
  role: string,
  member?: Partial<UserPermissions> | null,
  custom?: Partial<UserPermissions> | null,
): boolean {
  if (role === 'owner') return true;
  return Boolean({ ...member, ...custom }[key]);
}

export interface AccessMember {
  id: string;
  member_name: string | null;
  member_email: string;
  role: string;
  invite_status: string;
  permissions: Partial<UserPermissions> | null;
  custom_role_id: string | null;
}

export async function fetchAccessMembers(ownerId: string): Promise<AccessMember[]> {
  const { data, error } = await supabase
    .from('team_members')
    .select('id, member_name, member_email, role, invite_status, permissions, custom_role_id')
    .eq('account_owner_id', ownerId)
    .order('member_email');
  if (error) throw error;
  return (data ?? []) as AccessMember[];
}

export async function offboardMember(member: string, successor: string): Promise<void> {
  const { error } = await supabase.rpc('offboard_team_member', { p_member: member, p_successor: successor });
  if (error) throw error;
}

export type WorkCounts = Record<'jobs' | 'leads' | 'customers' | 'quotes' | 'invoices' | 'calls', number>;

/** Mirrors what offboard_team_member moves. */
export async function countOpenWork(member: string): Promise<WorkCounts> {
  const tables = ['jobs', 'leads', 'customers', 'quotes', 'invoices', 'calls'] as const;
  const entries = await Promise.all(
    tables.map(async (table) => {
      const base = supabase.from(table).select('id', { count: 'exact', head: true });
      const { count, error } = await (table === 'jobs'
        ? base.eq('assigned_technician_id', member).in('job_status', ['scheduled', 'en_route', 'in_progress'])
        : base.eq('assigned_to', member));
      if (error) throw error;
      return [table, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(entries) as WorkCounts;
}

export interface AccessEvent {
  id: number;
  action: string;
  subject: string;
  created_at: string;
}

export async function fetchAccessEvents(ownerId: string): Promise<AccessEvent[]> {
  const { data, error } = await supabase
    .from('team_access_events')
    .select('id, action, subject, created_at')
    .eq('account_owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as AccessEvent[];
}

/** Advisory pairs: the first permission is of little use without the second. */
const NEEDS = [
  ['can_issue_refunds', 'can_view_billing'],
  ['can_manage_security', 'can_view_audit_log'],
] as const;

export function permissionConflicts(p: Partial<UserPermissions>) {
  return NEEDS.filter(([a, b]) => p[a] && !p[b]);
}
