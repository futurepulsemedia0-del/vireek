# Live price guard

Checks every price the voice assistant says while the call is still running, and (in `enforce` mode) makes it retract a figure that is not in the Price Book.

## How it works
- Vapi sends each final assistant transcript line to `vapi-webhook` (`transcript` server message). `runPriceGuard` (`_shared/price-guard/runtime.ts`) reads the amounts in the line with `_shared/price-guard/engine.ts`.
- An amount is allowed only if it equals an active Price Book price, falls inside a range item, is the after-hours fee, a membership plan price, or a price returned by `lookup_price` on this call (`price_lookup_log`, including the after-hours total). When the sentence names a configured service (name or keyword), only that service's prices can ground it.
- `enforce`: the assistant is told, through Vapi live call control (`say`), to withdraw the figure. The sentence contains no number. At most two corrections per call (`price_guard_reserve_correction`).
- `shadow` (default): the wrong figure is recorded in `price_guard_events`, nothing is said.
- `off`: nothing runs. `PRICE_GUARD_DISABLED=1` on the function is the emergency switch for every account.
- The post-call check (`verifyPriceAccuracy`) uses the same engine, so the two never disagree on what counts as grounded.
- Chat widget replies that contain a money amount not present in the business brief or retrieved passages are replaced by a human handoff.

## Limits
- A wrong figure is withdrawn after it was spoken, not blocked beforehand.
- Number words are read in English only; digits and currency symbols work in every language.
- Discounts ("$20 off") and figures the caller said first can be flagged; run `shadow` for a week before `enforce`.
- Vapi: `serverMessages` must include `transcript`; `monitorPlan.controlEnabled` must stay on; control authentication is not supported.

## Operations
- Events older than 90 days are purged daily (`price_guard_purge`, pg_cron when installed).
- After the migrations run `npm run data:register` to add the two tables to the ownership register.
- Mode changes are written to `audit_log` (`price_guard_mode_*`).
