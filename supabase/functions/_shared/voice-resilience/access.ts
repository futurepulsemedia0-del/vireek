// Who may change Phone Resilience settings or place wizard test calls.
// Same permission that gates the "Phone Resilience" nav entry (DashboardNav.tsx: can_edit_business_profile).
// Pure: no I/O, shared by the edge function and vitest.

/** Account-scoped actions of voice-resilience-admin that need the permission. `status` stays readable by every account member (RLS already allows it). */
export const GATED_ACTIONS: ReadonlySet<string> = new Set(["set_org", "drill_set", "drill_log", "wizard_plan", "wizard_start", "wizard_status"]);

export interface PermissionSources {
  /** The signed-in user IS the account owner. */
  isOwner: boolean;
  teamPermissions?: Record<string, unknown> | null;
  customRolePermissions?: Record<string, unknown> | null;
}

export const PERMISSION_KEY = "can_edit_business_profile";

/** Fail closed: only a literal `true` grants. Missing, null, "true", 1 => denied. */
export function canManageVoiceResilience(s: PermissionSources): boolean {
  if (s.isOwner) return true;
  return s.teamPermissions?.[PERMISSION_KEY] === true || s.customRolePermissions?.[PERMISSION_KEY] === true;
}
