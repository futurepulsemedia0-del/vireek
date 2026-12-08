// @vitest-environment node
// Static guard: the gated operations must keep calling requireApproval BEFORE their irreversible step.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("dual approval wiring", () => {
  it("staff-impersonate asks for approval before the session row exists", () => {
    const src = read("staff-impersonate/index.ts");
    const gate = src.indexOf('action: "impersonation_grant"');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(src.indexOf('.from("staff_impersonation_sessions")\n      .insert('));
    expect(src).toContain("if (!approval.ok)");
  });

  it("dsar-non-customer asks for approval before suppressions, erasure or referrals", () => {
    const src = read("dsar-non-customer/index.ts");
    const gate = src.indexOf('action: "account_erasure"');
    expect(gate).toBeGreaterThan(-1);
    for (const step of ["suppressionHash(", "dsar_erase_property_enrichment", "dsar_controller_referrals"]) {
      expect(gate).toBeLessThan(src.lastIndexOf(step));
    }
    expect(src).toContain('if (kind === "delete")');
  });

  it("the plan override gate lives in the migration and is attached AFTER the write", () => {
    const sql = readFileSync(new URL("../../../migrations/20290313000000_approval_requests.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/AFTER INSERT OR UPDATE ON public\.account_module_entitlements/);
    expect(sql).toContain("CHECK (decided_by IS NULL OR decided_by <> requested_by)");
  });

  it("every action has a policy row in the migration", async () => {
    const { APPROVAL_ACTIONS } = await import("./requireApproval.ts");
    const sql = readFileSync(new URL("../../../migrations/20290313000000_approval_requests.sql", import.meta.url), "utf8");
    for (const a of APPROVAL_ACTIONS) expect(sql).toContain(`('${a}',`);
  });
});
