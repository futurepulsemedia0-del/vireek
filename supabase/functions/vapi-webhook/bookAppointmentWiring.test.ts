// Static regression guard for the book_appointment wiring in vapi-webhook/index.ts (same technique as callStartWiring.test.ts).
// Behaviour of the pure parts is covered in _shared/booking/voiceBookingSupport.test.ts; this fails if someone reorders or removes the pieces.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "supabase/functions/vapi-webhook/index.ts"), "utf8");

function between(start: string, end: string): string {
  const a = src.indexOf(start);
  expect(a, `missing: ${start}`).toBeGreaterThan(-1);
  const b = src.indexOf(end, a);
  expect(b, `missing: ${end}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe("toolBookAppointmentInner", () => {
  const body = between("async function toolBookAppointmentInner(", "/**\n * Public entry for the book_appointment voice tool.");

  it("reads the caller's time in the business zone and normalises it to an instant before anything uses it", () => {
    expect(body).toContain("loadTenantTimezone(admin, tenant.userId)");
    expect(body).toContain("parseCallerDatetime(rawWhen, tz)");
    expect(body.indexOf("parseCallerDatetime(")).toBeLessThan(body.indexOf("voiceBookingGuard("));
    expect(body).toContain("new Date(scheduledMs).toISOString()");
  });

  it("answers a redelivered tool call before the capacity guard can judge it against its own job", () => {
    const replay = body.indexOf("findVoiceBookedJob(admin, tenant.userId, `${vapiCallId}:${toolCallId}`)");
    const dup = body.indexOf("findDuplicateBooking(");
    const guard = body.indexOf("await voiceBookingGuard(");
    expect(replay).toBeGreaterThan(-1);
    expect(replay).toBeLessThan(guard);
    expect(dup).toBeLessThan(guard);
  });

  it("never speaks a server-local time and builds every success sentence in one place", () => {
    expect(body).not.toContain("toLocaleString()");
    expect(body).not.toContain("setUTCHours");
    expect(body).not.toMatch(/`Booked for \$\{customerName\}/);
    expect(body.match(/bookedMessage\(/g)!.length).toBeGreaterThanOrEqual(4);
  });

  it("keeps the idempotency key, the double-booking mapping and the commit hold", () => {
    expect(body).toContain("voice_idempotency_key");
    expect(body).toContain('jobError?.code === "23P01"');
    expect(body).toContain("holdBookingIfNeeded(");
  });

  it("passes the business zone to the technician suggestion", () => {
    expect(body).toContain("suggestTechnicianNote(admin, tenant, serviceType, scheduledDatetime, tz)");
    const fn = between("async function suggestTechnicianNote(", "async function toolBookAppointmentInner(");
    expect(fn).toContain("localDayBoundsUtc(");
    expect(fn).not.toContain("setUTCHours");
  });
});

describe("toolBookAppointment wrapper", () => {
  const wrapper = between("async function toolBookAppointment(", "async function toolCheckWeather(");
  it("recovers an already-written booking instead of reporting a system error", () => {
    expect(wrapper).toContain("toolBookAppointmentInner(");
    expect(wrapper).toContain("recoverBookedAfterFailure(");
    expect(wrapper).toContain("throw error");
  });
});

describe("handleToolCalls", () => {
  const body = between("async function handleToolCalls(", "// call lifecycle events");

  it("governs book_appointment (audit row + owner policy) before running it and records the outcome", () => {
    const c = between('case "book_appointment": {', 'case "check_weather":');
    expect(c.indexOf("governVoiceTool(")).toBeLessThan(c.indexOf("toolBookAppointment("));
    expect(c).toContain("if (!gov.allow) { result = gov.spoken; break; }");
    expect(c).toContain("recordVoiceToolOutcome(");
    expect(c).toContain("payload: {");
  });

  it("prepends the emergency safety instruction on EVERY return path, including denials", () => {
    expect(body).toContain("const withSafety =");
    expect(body).not.toMatch(/return \{ toolCallId, result \};\s*\n\s*if \(emergencyPrefix\)/);
    expect(body).toContain("result: withSafety(g.spoken)");
    expect(body).toContain("return { toolCallId, result: withSafety(result) };");
  });

  it("records the trace from the raw result so booked=true is not lost behind the safety prefix", () => {
    const traceAt = body.indexOf("isBookingSuccess(result)");
    const returnAt = body.indexOf("return { toolCallId, result: withSafety(result) };");
    expect(traceAt).toBeGreaterThan(-1);
    expect(traceAt).toBeLessThan(returnAt);
  });
});

describe("toolRescheduleAppointment", () => {
  const body = between("async function toolRescheduleAppointment(", "async function toolRequestHumanTransfer(");
  it("reads the new time in the business zone and says it back in that zone", () => {
    expect(body).toContain("parseCallerDatetime(args.new_datetime, tz)");
    expect(body).toContain("formatBookedTime(newDatetime.getTime(), tz)");
    expect(body).not.toContain("toLocaleString()");
  });
  it("maps the double-booking constraint to an offer of another time", () => {
    expect(body).toContain('updateError?.code === "23P01"');
  });
  it("area technician pick uses the business day", () => {
    expect(src).toMatch(/pickAreaTechnician\([\s\S]{0,200}job\.scheduled_datetime,\s*tz,/);
  });
});
