# Ethics, liability and what may never be randomized

## Equipoise
An experiment can only leave `draft` if the **account owner** attests that every arm is currently accepted practice and none is expected to be unsafe or non-compliant. Stored: who, when, text version. Arms come only from the versioned registry; experimental arms only from class `randomizable`.

## Never randomized (hard-coded, outside the statistics)
Gas, carbon monoxide, electrical hazard, fire/smoke, flooding, sewage, structural issues, vulnerable-customer extreme-temperature situations; emergency jobs; VIP customers; contracted-SLA jobs; any job whose safety screen is unavailable (fail closed); any job with hazard words in its text (defence in depth, English only — a limitation).
No arm may omit a legally or manufacturer-required step; procedures flagged `required_by_regulation` cannot be contrasted at all. A property test (4,000 random configurations × hazard fixtures) shows no configuration can enroll an excluded job.
The structured screen reuses `SafetyReason` from Remote Resolution; the caller passes its result. This module adds only the text net and never re-implements detection.

## Overrides
The technician and the dispatcher can always do it differently, with a reason code (`customer_request`, `equipment_condition`, `missing_parts_or_tools`, `safety_concern`, `time_constraint`, `technician_judgment`, `other`). Overrides are logged, analysed (ITT primary, IV secondary), never hidden or penalised.

## Kill switches and auto-pause
Global (env), per-account (`experiment_settings.kill_switch`), per-experiment (`experiments.kill_switch`). A pre-registered callback-rate ceiling, or any safety-flagged event on an experiment job, pauses automatically and notifies the owner. Thresholds are owner-supplied placeholders.

## Technicians
Pseudonymous ids only; never ranked, never shown in results; clustering is for inference, not evaluation.

## OPEN HUMAN / LEGAL decisions (not decided here — docs/NEEDS_HUMAN.md §F)
Customer disclosure and consent for randomized procedures; jurisdictional questions (consumer protection, licensing, insurance, employment rules on measuring technicians); whether pooling needs new consent wording (the flow contributes nothing until mapped to an SDE domain); data-retention period; equipoise wording; review of every registry procedure.

## Data retention
Assignments/outcomes/snapshots cascade-delete with the account or job. No retention period is set; propose one with counsel.
