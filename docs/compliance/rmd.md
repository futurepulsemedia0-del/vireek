# Robocall Mitigation Database (RMD): who files, evidence, attestation

Owner: TODO(owner) (compliance lead). Status: **DRAFT engineering record. Not legal advice. It does not say whether Vireek or any carrier must file.**

Markers: **[COUNSEL]** = a legal conclusion counsel must make. **[VERIFY]** = a fact not yet confirmed against a primary source.
"Read in repo" = found by reading this repository's files; nothing was run against a carrier, the database or a phone network.

## 1. Question and current answer

**Must Vireek file in the RMD itself, or do its carriers file, or both?**
Current answer: **undecided [COUNSEL] [VERIFY against the regulator's current rules].** Engineering cannot settle it. This document
collects the facts counsel needs and the evidence the owner must gather.

Decision table. Fill the right-hand column only from counsel's written answer.

| If counsel concludes Vireek is... | Who files | Counsel answer | Date |
|---|---|---|---|
| Software used on top of a carrier's service; the carrier is the provider of the voice service | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| A reseller or agent of a carrier | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| A provider of voice service in its own right (see `telecom-status.md` section 2) | TODO(counsel) | TODO(counsel) | TODO(counsel) |
| Something else | TODO(counsel) | TODO(counsel) | TODO(counsel) |

Related: `docs/compliance/telecom-status.md` section 5, items 1, 2 and 7 (these are the same open questions).

## 2. Facts read in repo (what counsel needs to know about Vireek's calling)

| Fact | Where |
|---|---|
| Customer numbers are bought through Twilio and attached to the customer account | `telecom-status.md` section 1 (`phone_numbers`, `pbx_lines`) |
| Softphone, bridges and AI outbound calls place calls to the public network through carrier legs | `telecom-status.md` sections 1 and 3 |
| Caller ID shown is one of the account's own numbers; there is no other caller-ID source | `docs/security/FRAUD_ABUSE_PREVENTION.md` (spoofing row), `telecom-status.md` section 1 |
| The repo does **not** sign calls and does not set or choose an attestation level | `docs/security/FRAUD_ABUSE_PREVENTION.md` ("No STIR/SHAKEN work here") |
| Telephony providers named as sub-processors: Twilio Inc., Telnyx LLC (failover), Vapi Inc. | `src/lib/subprocessors.ts` |
| Number reputation polling can report an attestation level, but no real provider is connected: it stores `unknown` | `supabase/functions/_shared/number-health/core.ts` (stub adapter), table `number_health` |
| Customers are told to ask their carrier about attestation | `src/lib/telephonyBrand.ts` |

Not known from the repo: which provider carries which call in production, whether any provider routes calls on Vireek's behalf under its own
RMD entry, and whether Vireek has any filing of its own. TODO(owner): confirm from provider contracts and consoles.

## 3. Evidence of carrier filings (fill in; do not guess)

The same fields are kept in the staff provider register: `/staff/telecom-providers` (table `telecom_provider_register`, columns `rmd_number`,
`rmd_status`, `rmd_verified_on`, `rmd_evidence_ref`). Keep this table and the register consistent, or delete this table once the register is the record.

| Provider | RMD number | Evidence (link, screenshot name or ticket) | Checked on | Checked by |
|---|---|---|---|---|
| Twilio Inc. | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Telnyx LLC | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Vapi Inc. (and its upstream carrier) | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Vireek itself, if counsel says it must file | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |

Rule used by the register: a provider is shown as "Listed" only when the number, the check date and the evidence location are all entered.

## 4. STIR/SHAKEN attestation level used

| Question | Answer |
|---|---|
| Attestation level Vireek's calls carry today | **Not recorded. Unknown.** The repo neither sets nor reads it (section 2). TODO(owner): get it from each carrier |
| Who signs the calls | TODO(owner): per carrier, per number or trunk |
| Does the level differ by number (for example numbers Vireek's customers brought themselves)? | TODO(owner) |
| Proof | TODO(owner): carrier statement or console screenshot, stored where the register's `attestation_evidence_ref` points |

The register field `attestation_level` accepts `unknown`, `A`, `B`, `C`, `mixed` or `not_applicable`. It starts at `unknown` and is changed only by a person with proof.

## 5. Checklist

- [ ] Counsel's written answer to section 1 is recorded above (date and who).
- [ ] Each provider's RMD number is entered in `/staff/telecom-providers`, with the check date and where the proof is kept.
- [ ] Each provider's RMD entry was looked up in the regulator's database by someone at Vireek, not copied from the provider's marketing page.
- [ ] Attestation level is confirmed per provider and recorded with proof (section 4).
- [ ] If counsel says Vireek must file: filing made, certification kept, number and date entered, contact details current. TODO(counsel)
- [ ] Customer-brought numbers: who is responsible for their attestation is written down. TODO(counsel)
- [ ] Re-verification interval chosen (register default is 180 days; it is a reminder setting, not a legal period).
- [ ] `us-stir-shaken` and the telecom entries in `docs/compliance/regulatory-calendar.json` are reviewed and their dates updated.
- [ ] Contract terms about the provider's own regulatory status are on file (`contract_ref` in the register). TODO(owner)

## 6. What the owner must supply

TODO(counsel): section 1 answer and who is responsible for customer-brought numbers. TODO(owner): provider RMD numbers and evidence,
attestation levels and proof, the person who re-verifies, and contract references.

## 7. Open decisions

- Whether this document or the provider register is the single record once the register is filled in.
- Reminder channel for "re-verify" (the register page shows it; nothing sends a message).
