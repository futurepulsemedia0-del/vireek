# Maintenance-agreement renewals: consent, price-change notice, campaign list (task 64)

Core renewal flow already existed (migration `20271101000000`, `_shared/membershipRenewal/*`, `/dashboard/memberships/renewals`, daily `membership-lifecycle-agent`). This pass adds only the gaps.

## What was added
| Gap | Change |
|---|---|
| Price-increase charged without proof the member was told | `price_change_notice_sent_at` on cycles; `priceChangeGate` holds the off-session charge and sends a pay link unless a notice was sent >= `PRICE_CHANGE_MIN_NOTICE_DAYS` before the renewal date, or the member accepted the quote |
| Consent only a timestamp | Append-only `membership_auto_renew_consents` (granted/revoked + amount + card at that moment), written by a trigger on `memberships` |
| No campaign list | `/dashboard/memberships/renewals/campaign`, edge function `membership-renewal-campaign` (list, send reminder, 72h cooldown, CSV export) |
| Cron | None added: the existing daily agent runs the gate |

## Known limits (honest)
- `notify()` in the pipeline reports "attempted", not "delivered". The price-notice timestamp therefore means "sent to the provider", the same bar the existing 60/30/7 notices use.
- Held charges reuse the `charge_requires_action` counter (no response-shape change).
- Monthly plans have a 7-day cycle window, so any price increase on a monthly plan is held and handled by pay link.
- Reminder claims are inserted before sending; two simultaneous requests for the same cycle could both pass the cooldown check.

## You must supply
| Item | Owner |
|---|---|
| Legally required minimum notice days for auto-renewal price increases (state/contract) | TODO(counsel) |
| Required wording of the price-change notice and cancellation language | TODO(counsel) |
| Auto-renew consent text shown at card capture, and its version | TODO(counsel) |
| Retention period for the consent ledger | TODO(counsel) |
| Whether reminders count as service or marketing under your SMS/email consent rules | TODO(counsel) |

## Open decisions
1. Permission for the campaign list is owner or `can_view_billing`; change if you want a different role.
2. Should a held price-increase renewal also pause the membership until confirmed? Today it stays active and the member is given a pay link.
3. Add a `price_change_notice_days` setting per plan instead of the constant?
