# Quebec Law 25 and UK PECR - what is implemented

DRAFT, not legal advice. TODO(counsel) on every rule. Static work only; SQL was not executed.

| Item | Shipped | Not done / needs owner |
|---|---|---|
| Privacy officer contact | `src/lib/compliance/privacyOfficer.ts` + `PrivacyOfficerContact` on `/privacy`; renders nothing until filled | TODO(owner): name the title and mailbox. TODO(counsel): French version and placement |
| Quebec consent logging | `privacy_consent_events` (append-only, RLS), RPC `privacy_record_consent_event`, auto-log of `customers.marketing_opt_in` changes | Forms still need to call `recordPrivacyConsentEvent` with notice version and hash; the trigger logs regime `OTHER` because customer region is not known in SQL |
| PIA record | `docs/compliance/pia/` (process, template, register) | No PIA completed |
| PECR rules | `supabase/functions/_shared/compliance/pecrMarketing.ts`; UK soft opt-in in `evaluateMarketingConsent` now needs proof an opt-out was offered | Not wired into `lifecycle-touch-tick` or email campaigns: both already send only to customers with explicit opt-in, so they are stricter than PECR today. Wiring needs a verified recipient-region source |

Open decisions: recipient region source; whether to retain consent evidence after erasure (TODO(counsel)); `privacy_consent_events` vs the erasure and export coverage baselines.
