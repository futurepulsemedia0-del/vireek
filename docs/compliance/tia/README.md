# Transfer Impact Assessments (TIA)

> DRAFT for counsel. Not legal advice. Template: `docs/compliance/transfers-and-contracts.md` section 3 (one TIA per sub-processor).

Worked example: [`vapi.md`](vapi.md). To add another processor, copy it, keep the seven headings, then add or update its entry in [`tracker.json`](tracker.json).

| Command | What it does |
| --- | --- |
| `npm run tia:write` | Regenerates the table below from `src/lib/subprocessors.ts` and `tracker.json`. |
| `npm run tia:check` | CI gate: fails on an unknown or duplicate processor name, a missing TIA file, an `approved` row without reviewer, dates, counsel reference and mechanism, a real conclusion on a row that is not `approved`, or a stale table. |
| `npm run test:scripts:tia` | Unit tests for the tracker and for the file paths cited in `vapi.md`. |

A processor without an entry in `tracker.json` is `not_started`. Status order: `not_started`, `in_progress`, `drafted_pending_counsel`, `approved`.

<!-- BEGIN GENERATED:tia-tracker -->
57 listed: 56 not_started, 0 in_progress, 1 drafted_pending_counsel, 0 approved.

| Processor | Listed location | Status | TIA | Mechanism | Conclusion | Next review |
| --- | --- | --- | --- | --- | --- | --- |
| Supabase, Inc. | United States | not_started | — | — | — | — |
| Vercel Inc. | United States | not_started | — | — | — | — |
| Vapi Inc. | United States | drafted_pending_counsel | `docs/compliance/tia/vapi.md` | TODO(counsel) | TODO(counsel) | — |
| Google LLC (Gemini API) | United States | not_started | — | — | — | — |
| Groq, Inc. | United States | not_started | — | — | — | — |
| Cerebras Systems Inc. | United States | not_started | — | — | — | — |
| Cloudflare, Inc. (Workers AI) | United States | not_started | — | — | — | — |
| OpenRouter, Inc. | United States | not_started | — | — | — | — |
| Anthropic, PBC | [VERIFY] United States | not_started | — | — | — | — |
| Cohere | [VERIFY] | not_started | — | — | — | — |
| ElevenLabs | [VERIFY] | not_started | — | — | — | — |
| Twilio Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Telnyx LLC | [VERIFY] United States | not_started | — | — | — | — |
| Daily.co | [VERIFY] | not_started | — | — | — | — |
| Stripe, Inc. | United States | not_started | — | — | — | — |
| Resend | United States | not_started | — | — | — | — |
| Sentry (Functional Software, Inc.) | United States | not_started | — | — | — | — |
| Google LLC (Google Analytics) | United States | not_started | — | — | — | — |
| PagerDuty, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Google LLC (Google Calendar) | United States | not_started | — | — | — | — |
| Intuit Inc. (QuickBooks) | United States | not_started | — | — | — | — |
| Zapier, Inc. | United States | not_started | — | — | — | — |
| Xero Limited | [VERIFY] | not_started | — | — | — | — |
| Sage Intacct | [VERIFY] United States | not_started | — | — | — | — |
| Oracle NetSuite | [VERIFY] United States | not_started | — | — | — | — |
| Zoho Corporation | [VERIFY] | not_started | — | — | — | — |
| Gusto, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| HubSpot, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Salesforce, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Pipedrive | [VERIFY] | not_started | — | — | — | — |
| Jobber | [VERIFY] | not_started | — | — | — | — |
| Housecall Pro | [VERIFY] United States | not_started | — | — | — | — |
| ServiceTitan, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| RealPage, Inc. (Buildium, Propertyware) | [VERIFY] United States | not_started | — | — | — | — |
| Yardi Systems, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Samsara Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Splunk | [VERIFY] | not_started | — | — | — | — |
| Klaviyo, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Slack Technologies, LLC | [VERIFY] United States | not_started | — | — | — | — |
| Microsoft Corporation | [VERIFY] United States | not_started | — | — | — | — |
| Meta Platforms, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Telegram | [VERIFY] | not_started | — | — | — | — |
| Plaid Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Wisetack, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| TaxJar, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Checkr, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Lob.com, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Sinch | [VERIFY] | not_started | — | — | — | — |
| Apple Inc. | [VERIFY] United States | not_started | — | — | — | — |
| Google LLC (Firebase Cloud Messaging, Business Profile, Ads, BigQuery, Maps) | [VERIFY] United States | not_started | — | — | — | — |
| Yelp Inc. | [VERIFY] United States | not_started | — | — | — | — |
| RentCast | [VERIFY] United States | not_started | — | — | — | — |
| ATTOM Data Solutions | [VERIFY] United States | not_started | — | — | — | — |
| Formspark (submit-form.com) | [VERIFY] | not_started | — | — | — | — |
| Formspree, Inc. | [VERIFY] United States | not_started | — | — | — | — |
| OpenFreeMap | [VERIFY] | not_started | — | — | — | — |
| Cloudflare, Inc. (Turnstile, TURN, DNS) | [VERIFY] United States | not_started | — | — | — | — |
<!-- END GENERATED:tia-tracker -->
