# Call scoring (transcript -> validated score)

**Inline path.** `vapi-webhook` (end-of-call-report) -> `analyzeCallIntelligence()` -> `_shared/call-scoring/analyze.ts` -> AI Router task `call_intelligence`. Runs only when the recording decision allows storing the transcript. The model reply is untrusted: `_shared/call-scoring/normalize.ts` validates it (0-100 integer scores, enums, length caps, dedupe). A missing or invalid score is never replaced by a default.

**Sweep path.** `call-score-backfill` (cron, every 5 minutes) claims calls that still have no `call_score` through `claim_calls_for_scoring()` (`FOR UPDATE SKIP LOCKED`, 10 minutes after the call, default 7-day lookback, voicemails excluded).

| score_status | meaning |
|---|---|
| NULL | scoring not attempted yet |
| scoring | claimed; reclaimed after 15 minutes if the worker died |
| pending_retry | AI error / invalid output / budget pause; retried with 5, 10, 20, 40 minute backoff |
| scored | `call_score` written (set by trigger, whichever path wrote it) |
| failed | 5 attempts used; `score_error` holds the reason code |
| skipped | sealed transcript, or transcript too short |

**Configuration.** `CRON_SECRET` (shared with other crons), secret `CALL_SCORING_BACKFILL=off` pauses the sweep. Deploy: `supabase functions deploy call-score-backfill --no-verify-jwt`. Schedule: `POST /functions/v1/call-score-backfill` with header `X-Cron-Secret`, body `{}` or `{"limit":10,"lookbackDays":7}`.

**Budget.** The account's AI budget applies (`accountId` is passed to the AI Router). An account over budget is paused for 6 hours without using up attempts.

**Operate.**
- Backlog: `select score_status, count(*) from calls where call_score is null and transcript is not null group by 1;`
- Failed calls and their reason code: `select id, score_error, score_attempts from calls where score_status = 'failed' order by call_datetime desc limit 50;`
- Re-queue failed calls after fixing the cause (service role only): `update calls set score_status = 'pending_retry', score_attempts = 0, score_next_attempt_at = now() where score_status = 'failed';`

**Known limits.**
- Human-handled PBX calls get a transcript only for voicemail (Twilio transcription in `pbx-voice`). No speech-to-text provider processes `pbx_recordings`, so those calls are not scored.
- Sealed transcripts (`sealed://...`) are skipped, not decrypted.
- `memory_facts` are produced only by the live webhook (they need the caller number); the sweep does not save them.
- `call_score` / `lead_score` and the scoring bookkeeping are writable only by service role (guard triggers). `booking_outcome` stays client-writable.

**Rollback.** See the ROLLBACK blocks in `20290404000100_call_scoring_guard_scores.sql` and `20290404000000_call_scoring_pipeline.sql` (apply in that order), after pausing the cron and setting `CALL_SCORING_BACKFILL=off`.
