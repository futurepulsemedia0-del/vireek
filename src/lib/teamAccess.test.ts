import { describe, expect, it, vi } from 'vitest';
import { effectivePermission, permissionConflicts } from './teamAccess';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('effectivePermission', () => {
  it('grants owners everything', () => expect(effectivePermission('can_export_data', 'owner')).toBe(true));
  it('denies by default', () => expect(effectivePermission('can_export_data', 'member')).toBe(false));
  it('lets a custom role override member flags', () =>
    expect(effectivePermission('can_manage_team', 'admin', { can_manage_team: true }, { can_manage_team: false })).toBe(false));
});

describe('permissionConflicts', () => {
  it('flags refunds without billing', () => expect(permissionConflicts({ can_issue_refunds: true })).toHaveLength(1));
  it('passes a complete pair', () => expect(permissionConflicts({ can_issue_refunds: true, can_view_billing: true })).toHaveLength(0));
});
