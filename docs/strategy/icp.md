# Ideal customer profile (ICP): fill-in template

Status: **template**. Pre-filled only with facts found in this repository: the trades on `/industries` (`src/lib/industries.ts`) and the plans on `/pricing` (`src/lib/pricing.ts`). Everything else is `TODO(owner)`. Nothing here is a market claim, a customer count or a result. Read from the uploaded snapshot of the repo; re-check both source files in the live project before relying on a price or a trade name. Owner: TODO(owner) · Last reviewed: TODO(owner).

## 1. Starting point already in the repo

Vireek is positioned for home-service businesses where the owner or office cannot answer the phone while crews are on site (`docs/marketing/content-system.md` section 3 says the same). That sentence is the only buyer description the repo supports. The decisions below are yours.

## 2. Trades served (from `src/lib/industries.ts`: 13 trade pages)

Pain = what the trade page itself says, shortened. Fill the other columns per trade you decide to prioritise; leave a trade blank if you will not target it yet.

| Trade (slug) | Urgent call type on the page | Pain stated on the trade page | Size band | Tech stack in use | Buying trigger | Disqualifiers |
|---|---|---|---|---|---|---|
| HVAC (`hvac`) | no-heat / no-cool calls | peaks hit when the team is already on jobs; after-hours calls go to voicemail; dispatchers lose time on simple questions | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Plumbing (`plumbing`) | burst-pipe and sewer-backup calls | missed night calls; office staff relaying requests; urgent and minor calls handled alike | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Roofing (`roofing`) | storm-damage calls | call volume jumps after storms; insurance details must be captured right; field teams cannot answer | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Electrical (`electrical`) | no-power / safety calls | safety calls need escalation; after-hours estimate requests; techs cannot stop mid-job | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Restoration (`restoration`) | active flood / fire calls | time-sensitive calls; insurance information captured consistently; crews on active sites | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Locksmith (`locksmith`) | lockout emergencies | urgent calls need a fast ETA; after-hours jobs are hardest to cover; emergencies vs routine requests | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Pest Control (`pest-control`) | active infestation calls | callers want immediate reassurance; recurring-plan rescheduling calls; seasonal spikes | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Lawn Care & Landscaping (`lawn-care`) | seasonal booking calls | spring and fall call floods; weather rescheduling; design estimates mixed with simple signups | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Cleaning Services (`cleaning`) | new-client booking calls | inquiries arrive during active jobs; recurring-client rescheduling; commercial vs residential handling | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Pool Service (`pool-service`) | green-pool / equipment calls | urgent pool calls go to whoever answers; scheduling calls pull staff off routes; equipment triage | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Appliance Repair (`appliance-repair`) | no-fridge / no-washer calls | same-day urgency for the customer; phone diagnosis takes time; warranty vs non-warranty mixed | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Solar (`solar`) | system-down service calls | slow callbacks lose new installs; monitoring-alert triage; sales vs service routing | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |
| Painting (`painting`) | estimate requests | a missed call is a lost bid; crews on site all day; residential vs commercial questions | TODO(owner) | TODO(owner) | TODO(owner) | TODO(owner) |

Beachhead trades (the 1–3 you target first): TODO(owner).

## 3. Plan capacity (from `PRICING_PLANS` in `src/lib/pricing.ts`)

This is what each plan includes, not who should buy it. Use it as a reference when you fill "Size band".

| Plan | Price in repo | Voice minutes | Seats | Locations |
|---|---|---|---|---|
| Trial (`free`) | $0 | 60 min | 1 | 1 |
| Starter | $99/mo or $990/yr; 14-day trial CTA | 200 min, $0.25/min after | 2 | 1 |
| Professional (marked recommended) | $249/mo or $2,490/yr | 600 min, $0.25/min after | 5 | 1 |
| Business | $549/mo or $5,490/yr | 1,500 min, $0.25/min after | 15 | up to 3 |
| Enterprise | from $1,799/mo, annual contract; onboarding from $2,500 | 6,000 min committed, $0.20/min after | custom | custom |

Structural limits that follow from the table (facts, not a disqualification decision): more than 3 locations means Enterprise; a Trial or Starter account has one location. Whether any of this disqualifies a prospect: TODO(owner).

## 4. Tech stack: integrations named on the pricing page

Named in plan feature lists: ServiceTitan, Housecall Pro and Jobber sync (Professional); QuickBooks and Xero sync, payroll connectors (Business); API and webhook access, SSO (Enterprise). Whether each connector works end to end for a given customer: TODO(owner) verify against the live product before using it in qualification. Stack of the customers you actually want (field service software, accounting, phone system): TODO(owner).

## 5. Qualification worksheet (blank)

| Question | Answer that qualifies | Answer that disqualifies |
|---|---|---|
| Trade | TODO(owner) | TODO(owner) |
| Size (staff, trucks, locations) | TODO(owner) | TODO(owner) |
| Current phone handling and field-service software | TODO(owner) | TODO(owner) |
| Pain they feel today (use the trade's own wording from section 2) | TODO(owner) | TODO(owner) |
| Buying trigger (what happened recently) | TODO(owner) | TODO(owner) |
| Who decides and who pays | TODO(owner) | TODO(owner) |
| Disqualifiers (never fits, or fits later) | TODO(owner) | TODO(owner) |

## 6. What you must supply

1. The beachhead trades and why (your own sales or call data; the repo has none to cite).
2. Size bands, tech stack and buying triggers per trade.
3. Disqualifiers and the evidence behind each.
4. Confirmation that section 3 still matches the live pricing page and Stripe products.

Do not publish any ICP statement externally without checking it against `docs/claims-register.json`.
