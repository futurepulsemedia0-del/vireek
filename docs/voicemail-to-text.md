# Voicemail to text

Voicemail left on a tenant's phone system is recorded, transcribed, optionally summarised, and shown in
**Dashboard → Voicemails**. This page describes how it works, what protects it, and how to operate it.

## Data flow

1. **Capture.** Two voice paths record a voicemail and ask Twilio to transcribe it:
   - PBX (`pbx-voice`): recording in the private `pbx-media` bucket, row in `pbx_voicemails`, mirrored into `calls`.
   - Degraded-service fallback (`voice-front-door`): row in `calls` (`source_channel = 'voice_fallback'`).
2. **Transcript callback** (`vm-transcript`, Twilio-signed). Text is normalised (`_shared/voicemail/transcript.ts`) and
   written to `calls.transcript` through `storeCallTranscript` (`_shared/voicemail/storeTranscript.ts`).
   - Tenants whose seal policy covers transcripts get only the sealed value. If sealing fails, `sealed://unavailable` is
     stored. Plaintext is never written as a fallback.
   - `pbx_ensure_calls_row()` creates or finds the `calls` row under a row lock, so a transcript arriving before the
     recording is processed still lands in `calls`, and concurrent callbacks never create two rows.
3. **Triage queue.** A trigger on `calls` adds a row to `voicemail_insights` for each unsealed voicemail transcript.
4. **Worker** (`voicemail-triage-run`, cron, every minute). Claims up to 25 rows under a 5-minute lease, calls the AI Router
   task `voicemail_triage`, validates the output, and stores `summary`, `urgency`, `intent`, `callback_requested`, `language`.
5. **Inbox.** `list_voicemails()` returns a paginated feed. `read_voicemail_detail()` returns audio URL, transcript and
   summary for one voicemail and writes a sensitive-read log entry.

## What the AI can and cannot do

It produces display metadata only. It never contacts the caller, dispatches, books, or edits a customer record.
`calls.is_emergency` (set by the existing emergency pipeline) is a floor: the model can raise urgency, never lower it.
The UI labels a model-only emergency as "Possible emergency (AI-assessed)". Transcripts are fenced as untrusted data,
and the output is reduced to fixed enums and length caps before it is stored.

## Access

- Feed: the caller's own RLS on `calls`, `pbx_calls`, `pbx_voicemails`.
- Classification columns: readable by the tenant. `summary` is not column-granted; it is only returned by
  `read_voicemail_detail`, which requires `can_view_billing` / `can_view_all_jobs`, or access to the PBX mailbox that
  holds the voicemail, and is rate-limited and logged like transcripts.
- Marking as listened: `voicemail_mark_listened()` updates `calls` and, if the caller may access it, `pbx_voicemails`.

## Operations

| Task | How |
| --- | --- |
| Turn triage off (kill-switch) | Set feature flag `voicemail_ai_triage` to off. Pending rows become `skipped / flag_off`; the model is not called. |
| Roll out | Flag ships OFF at 0 %. Enable for one internal tenant first, review summaries, then raise the rollout. |
| Cron | `POST /functions/v1/voicemail-triage-run` every minute with header `X-Cron-Secret: <CRON_SECRET>`. Refuses to run without the secret. |
| Stuck or failed rows | `select status, last_error, attempts, count(*) from voicemail_insights group by 1,2,3;` After 5 attempts a row is `failed`. |
| Cost | Task is optional in `billing/costPolicy.ts` and can be paused by budget policy. Usage is attributed to the tenant (`accountId`). |
| Erasure | `voicemail_insights.user_id` is covered by `erase_user_rows`; rows also cascade with their call. |

## Known limits

- Transcription is Twilio's built-in `transcribe`. Its language and length limits should be confirmed in Twilio's
  documentation; recordings it cannot transcribe stay as audio with no transcript and no retry. A speech-to-text provider
  would be needed to change that (none is configured in this repository).
- Fallback-path voicemail has no playable audio in the dashboard (the Twilio recording URL needs credentials and is not copied).
- Tests: unit tests for the shared modules; migrations were exercised on a stand-in schema, not the production schema.
