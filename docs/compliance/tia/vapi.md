# TIA worked example: Vapi Inc.

> **DRAFT. Not legal advice. It reaches no conclusion on lawfulness.** Template: `docs/compliance/transfers-and-contracts.md` section 3. Every fact below is read from this repository (file cited). Every legal assessment is `TODO(counsel)`; every fact the repository cannot show is `TODO(owner)`. Nothing was run against a live Vapi account, database or contract.
>
> **Why Vapi first.** It is the only listed sub-processor that handles live call audio, transcripts and caller phone numbers for every call (`docs/vendor-exit/vapi.md`: criticality tier 1; 26 of 480 edge functions reach it). `docs/compliance/data-map.md` section 3 flags it as "Transfer outside region (needs mechanism + TIA)". `TODO(owner)`: if you prefer Supabase as the first example, copy this file; the same seven headings apply.

| Field | Value |
| --- | --- |
| Status | `drafted_pending_counsel` (see `tracker.json`) |
| Owner / reviewer / date | `TODO(owner)` / `TODO(counsel)` / `TODO(owner)` |
| Next review | at least annually, or when Vapi's certification status, its sub-processors or the destination law changes (template item 6) |

## 1. Processor, service, data classes, volumes

| Item | Fact | Evidence |
| --- | --- | --- |
| Service | Voice AI and telephony orchestration: answers and routes calls | `src/lib/subprocessors.ts` |
| Listed data types | Call audio, call transcripts, caller phone numbers | `src/lib/subprocessors.ts` |
| Data-map classes | D1 call audio (provider hosts the file; Vireek stores `calls.recording_url`), D3 transcripts and summaries, D4 caller identity | `docs/compliance/data-map.md` section 1 |
| Also sent to Vapi | Per-call context variables injected into the assistant (caller, customer-memory, service-area, language, recording-consent and AI-disclosure context), assistant and phone-number identifiers | `supabase/functions/vapi-webhook/index.ts` (`sharedVariableValues`), `docs/compliance/call-recording-vendor-capability.md` section 3 row 2 |
| Paths | Inbound (`supabase/functions/vapi-webhook/index.ts`), outbound dialing, speed-to-lead, interpreter, live-call control, CSR transfer, voice-studio test calls. Pay-by-phone code also references Vapi through `supabase/functions/_shared/pci/ports.ts`; `TODO(owner)`: confirm whether card digits can ever transit Vapi | `docs/vendor-exit/vapi.md` section 1 |
| Data subjects | Callers and outbound-call recipients (people with no Vireek contract), tenant staff on test or transferred calls | `docs/compliance/data-map.md` D4 |
| Volumes | `TODO(owner)` (calls per month by tenant country; not in the repository) | - |

## 2. Origin, destination, onward transfers

| Item | Fact |
| --- | --- |
| Origin countries | Not determinable from code. The code knows the tenant's `business_country` and the caller's US area code (`supabase/functions/_shared/compliance/recordingConsent.ts`). `TODO(owner)`: list tenant countries actually served. |
| Destination | Public list says "United States" (`src/lib/subprocessors.ts`). Where Vapi really stores and processes audio and transcripts: `TODO(owner)` (open question 2 in `docs/compliance/data-map.md`). |
| Region pinning | None for provider-side data. Regional recording buckets and sealed fields cover only Vireek's own copy (`src/lib/trustPack/regions.ts`, `supabase/functions/_shared/trust/vault.ts`); `eu` and `ca` are not enforced and UK and AU cannot be represented (`docs/compliance/data-map.md` section 2). |
| Onward transfers | The speech-to-text, conversation-LLM and voice vendors behind Vapi are configured in the Vapi dashboard and are **not named in the repository** (`docs/compliance/call-recording-vendor-capability.md` section 3 rows 3-5). `TODO(owner)`: obtain Vapi's sub-processor list and which of them our assistants use. |
| Exporter | Depends on which Vireek entity contracts and where it is established (open question 1, `docs/compliance/transfers-and-contracts.md` section 1). `TODO(counsel)`. |

## 3. Mechanism relied on

| Item | Fact |
| --- | --- |
| Executed DPA / SCCs / UK Addendum with Vapi | None in the repository. `docs/vendor-exit/vapi.md`: "contract / DPA / termination terms: not reviewed". |
| Data Privacy Framework status of Vapi | `TODO(owner)`: check the official DPF list; record the date checked. |
| Mechanism | `TODO(counsel)`. Candidates from the template only: DPF if certified, otherwise SCC Module 3 (processor to processor), plus the UK Addendum for UK-origin data. |

## 4. Destination-law assessment

`TODO(counsel)`: public-authority access laws relevant to call audio, transcripts and phone numbers held by a US voice-platform provider. Evidence to collect first (`TODO(owner)`): Vapi's signed DPA, its government-request policy and any transparency report, its security documentation, and its sub-processor list.

## 5. Supplementary measures

Only measures with evidence in the repository are marked present. None of them limits what Vapi itself can read.

| Measure | State | Evidence and limit |
| --- | --- | --- |
| Customer-held keys / sealing | Not applicable to Vapi's copy | Sealing and regional vault cover Vireek's stored copy only (`supabase/functions/_shared/trust/vault.ts`) |
| Pseudonymisation before sending | Not evidenced | No pseudonymisation step was found in the call-start path that builds the context sent to Vapi (`supabase/functions/vapi-webhook/index.ts`) |
| Redaction | Partial, after receipt | Card data is redacted from stored transcripts and summaries (`redactCallTranscript`, `redactCardData` in `supabase/functions/vapi-webhook/index.ts`); this does not stop Vapi from having received the audio or transcript |
| Recording suppression at the provider | Built, **off by default** | `CALL_RECORDING_GATE_MODE` unset means `shadow`: nothing changes at the provider. Provider behaviour under `enforce` is unproven (`docs/compliance/call-recording-vendor-capability.md` section 5) |
| AI disclosure and recording notice | Built | `supabase/functions/_shared/compliance/callStartPlan.ts` |
| Deletion at the provider | Adapter exists, unverified | `DELETE https://api.vapi.ai/call/{id}` in `supabase/functions/_shared/compliance/providerAdapters.ts` (the code itself says to verify against Vapi's docs); whether it removes audio, transcript and logs: `TODO(owner)` |
| Zero-retention or no-training terms | Not evidenced | `docs/ai-governance/ai-policy.md` section 3 forbids training use unless contractually confirmed; `TODO(owner)`: confirm for Vapi and its sub-processors |
| Encryption at Vapi, access controls, retention period | Not evidenced | `TODO(owner)`: vendor documentation or contract clause |

## 6. Residual risk, reviewer, dates

| Field | Value |
| --- | --- |
| Residual risk rating | `TODO(counsel)` |
| Reviewer and date | `TODO(counsel)` / `TODO(owner)` |
| Next review | `TODO(owner)` (at least annually) |

## 7. Conclusion

`TODO(counsel)`: proceed / proceed with measures / stop. The tracker refuses a real conclusion until the row is `approved` with a reviewer, date, counsel reference and mechanism (`scripts/compliance/tia-tracker.mjs`).

## Facts to supply (closes the `TODO(owner)` items)

1. Calls per month by tenant country, and which countries are served.
2. Vapi's actual storage and processing regions, plus a custom-storage or zero-retention option if offered.
3. The signed Vapi DPA, its SCC or UK Addendum terms, and its DPF listing (with date checked).
4. Vapi's sub-processors and the STT, LLM and voice vendors our assistants use.
5. Whether card digits can transit Vapi on the pay-by-phone path.
6. Whether `DELETE /call/{id}` removes audio, transcript and logs, and how fast.
7. Which Vireek legal entity signs with customers and where it is established.
