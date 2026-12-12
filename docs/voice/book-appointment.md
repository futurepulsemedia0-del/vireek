# Voice tool: `book_appointment`

Entry: `supabase/functions/vapi-webhook/index.ts` → `handleToolCalls` → `toolBookAppointment` (wrapper) → `toolBookAppointmentInner`.

## Order of checks
1. Voice-security gate (`voice-security/toolPolicy.ts`): allowlisted args, rate limits (3 per call, 6 per caller per day).
2. Governance (`agent-run/voiceGovernance.ts`, slug `voice_book_appointment`): one audit row per attempt. If the owner tightened the policy, the caller hears a hand-off line and the request (name, phone, service, requested time) stays in `agent_action_log`. Infrastructure failure fails OPEN.
3. Time parsing (`booking/voiceBookingSupport.ts`): a time with an explicit offset is taken as given; an ISO time without one is the business's wall clock (`business_profile.timezone`, UTC if unreadable). Bare dates, junk, impossible dates and times skipped by a DST jump are refused. Past times are refused.
4. Surge cap, service-area gate.
5. Replay: same `callId:toolCallId` returns the stored booking (index `uq_jobs_voice_idempotency`); same call + customer + instant returns the existing job.
6. Capacity guard (`voiceBookingGuard`), commit-threshold hold (`holdBookingIfNeeded`).
7. Insert into `jobs`. `jobs_no_double_booking` (EXCLUDE) is the final arbiter: `23P01` → "offer another time".
8. Post-insert steps (call status, incident link, CRM push, dispatch). If one throws, the wrapper answers from the stored job (`recoverBookedAfterFailure`), so the caller is not told "system error" for a booking that exists.

## Contracts that must not change
- Success text starts with `Booked for ` (`observability/recorder.ts: isBookingSuccess` classifies on it).
- The emergency safety prefix is added to what the model hears, after the trace is recorded.
- No schema change: all guarantees come from existing constraints.

## Tests
`booking/voiceBookingSupport.test.ts`, `voice-security/toolPolicyDatetime.test.ts`, `agent-run/voiceGovernancePayload.test.ts`, `vapi-webhook/bookAppointmentWiring.test.ts` (static wiring guard).
