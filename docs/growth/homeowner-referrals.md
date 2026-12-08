# Homeowner refer-a-friend (reward ledger, fraud limits, attribution)

Owner: TODO(owner). Not legal or tax advice. TODO(counsel): review before launch.

## How it works
1. A homeowner's link is `/r/<CODE>` (created from Dashboard > Referrals > Links, or automatically when they open the customer portal).
2. A friend who books through the link becomes a customer with `referred_by_code`. A **pending** referral is created at booking and the friend's first job is stored as `attributed_job_id`.
3. When the friend's invoice is paid the referral **converts** and is priced by the contractor's reward rules (credit, discount %, cash or gift card).
4. Limits run at conversion. A referral over a limit is **held** (never deleted). A manager releases it or marks it not eligible in Referrals > Safeguards.
5. A manager records the payout (Referrals > Payouts). The homeowner sees it in the portal under Refer & Earn.

## Limits (Referrals > Safeguards)
| Check | Always on? | Default |
| --- | --- | --- |
| Referrer and friend share a phone or e-mail | yes | held |
| Same phone/e-mail referred twice under one code | with limits | held |
| Rewards per person, 30 days | with limits | 5 |
| Rewards per person, all time | with limits | 50 |
| Monthly reward budget | with limits | none |

The defaults are engineering defaults. TODO(owner): decide the real numbers per account.

## Not covered (decide before launch)
- TODO(counsel): rules on referral incentives, gift-card terms and expiry, and any tax reporting for rewards.
- TODO(owner): who buys and hands over gift cards. Vireek stores the payout method and note only, never card numbers.
- Click counts (`track_referral_click`) are not rate limited. Rewards never depend on clicks, but the count can be inflated.
- Held rewards still appear in the leaderboard's "unpaid" column.

## Verify
- SQL: run `20290313000000_referral_gift_card_fraud_ledger.sql`, then: create a referrer and a friend with the same phone, convert the friend, and confirm `held_at` and `hold_reasons = {self_referral}`; `record_referral_payouts` must refuse it until `resolve_referral_hold(id, 'release')`.
- Rollback: `supabase/rollback/20290313000000_referral_gift_card_fraud_ledger.rollback.sql`.
