import { describe, expect, it } from "vitest";
import { canManageVoiceResilience, GATED_ACTIONS } from "./access.ts";

describe("canManageVoiceResilience", () => {
  it("owner is allowed", () => expect(canManageVoiceResilience({ isOwner: true })).toBe(true));
  it("team member without the permission is denied", () => {
    expect(canManageVoiceResilience({ isOwner: false, teamPermissions: { can_edit_business_profile: false } })).toBe(false);
    expect(canManageVoiceResilience({ isOwner: false, teamPermissions: {} })).toBe(false);
    expect(canManageVoiceResilience({ isOwner: false })).toBe(false);
  });
  it("team member with the permission, directly or via custom role, is allowed", () => {
    expect(canManageVoiceResilience({ isOwner: false, teamPermissions: { can_edit_business_profile: true } })).toBe(true);
    expect(canManageVoiceResilience({ isOwner: false, teamPermissions: null, customRolePermissions: { can_edit_business_profile: true } })).toBe(true);
  });
  it("fails closed on non-boolean values", () => {
    for (const v of ["true", 1, "yes", {}, []]) expect(canManageVoiceResilience({ isOwner: false, teamPermissions: { can_edit_business_profile: v } })).toBe(false);
  });
  it("every mutating or wizard action is gated, status is not", () => {
    for (const a of ["set_org", "drill_set", "drill_log", "wizard_plan", "wizard_start", "wizard_status"]) expect(GATED_ACTIONS.has(a)).toBe(true);
    expect(GATED_ACTIONS.has("status")).toBe(false);
  });
});
