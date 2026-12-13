// Static regression guard for the call-routing / time-zone wiring in vapi-webhook/index.ts.
// It cannot prove runtime behaviour (see _shared/call-routing/*.test.ts for that); it fails when someone removes
// the pieces that keep the custom routing fail-open, emergency-first and time-zone-correct.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "supabase/functions/vapi-webhook/index.ts"), "utf8");
const count = (needle: string) => src.split(needle).length - 1;

describe("vapi-webhook call routing wiring", () => {
  it("reads business_profile.timezone in every tenant query", () => {
    expect(count('commercial_sla_policy, timezone"')).toBe(3);
    expect(count('commercial_sla_policy"')).toBe(0);
  });

  it("passes the tenant time zone to every hours / on-call computation", () => {
    expect(count("isAfterHoursAt(tenant.businessHours, tenant.holidays, now, tenant.timezone)")).toBe(1);
    expect(count("isAfterHoursAt(tenant.businessHours, tenant.holidays, new Date(), tenant.timezone)")).toBe(1);
    expect(count("resolveOnCallTarget(tenant.onCallSchedule, new Date(), tenant.timezone)")).toBe(1);
    expect(count("isAfterHoursAt(tenant.businessHours, tenant.holidays, new Date())")).toBe(0);
  });

  it("keeps the legacy UTC path when no time zone is known", () => {
    const fn = src.slice(src.indexOf("function isAfterHoursAt("), src.indexOf("function buildAfterHoursContextVariable("));
    expect(fn.indexOf("if (timezone) return isAfterHoursInZone(")).toBeGreaterThan(-1);
    expect(fn.indexOf("checkTime.toISOString().slice(0, 10)")).toBeGreaterThan(fn.indexOf("if (timezone)"));
  });

  const handler = src.slice(src.indexOf("async function handleTransferDestinationRequest("));
  const selection = handler.slice(handler.indexOf("const routing = await routeTransfer("), handler.indexOf("if (!isValidE164(destinationNumber))"));

  it("transfer: the existing emergency target always wins; custom routing acts only in live mode", () => {
    expect(selection).toContain('killed: Deno.env.get("CALL_ROUTING_LIVE_DISABLED") === "1"');
    expect(selection).toMatch(/emergencyTarget \?\? \(routing\.mode === "live" \? routing\.number : null\) \?\? humanTransferTarget \?\? tenant\.forwardingNumber/);
  });

  it("transfer: failures and shadow decisions are logged without phone numbers", () => {
    expect(selection).toContain('"call_routing_failed_open"');
    expect(selection).toContain("decision: routing.summary");
    expect(selection).not.toMatch(/routing\.number[^!=\n]*\}\)/); // the number itself is never logged
  });

  it("transfer: the emergency flag comes from calls.is_emergency", () => {
    expect(handler).toContain("isEmergencyCall = Boolean(callRow?.is_emergency);");
    expect(selection).toContain("emergency: isEmergencyCall");
    expect(selection).toContain("timezone: tenant.timezone");
  });
});
