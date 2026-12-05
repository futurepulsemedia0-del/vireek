# WAF / DDoS / rate-limit posture (SOC 2 control NET-01)

Status: DRAFT template. Facts marked **[repo]** were verified in this checkout. Everything about Cloudflare/Vercel dashboard state is `TODO(verify)`: it cannot be proven from the repository. Fill the tables, attach dated screenshots/exports as evidence, then update `NET-01` in `docs/compliance/soc2/controls.json`.

## 1. Request path

| Hop | What is there | Evidence |
|---|---|---|
| DNS / edge | Cloudflare custom domains `vireek.com`, `www.vireek.com` routed to the Worker | **[repo]** `wrangler.jsonc` |
| Worker | `worker/index.ts` (replaces Vercel; `run_worker_first: true`). No rate limiting, bot or WAF logic in the Worker code | **[repo]** |
| Legacy host | `vercel.json` still defines headers/CSP/rewrites. TODO(owner): is Vercel still serving any production traffic? | **[repo]** |
| Backend | Supabase Edge Functions (`supabase/functions/*`), 82 with `verify_jwt = false` in `supabase/config.toml` | **[repo]** |
| Bot challenge | Cloudflare Turnstile widget in auth and audit forms (`src/lib/captcha.ts`, `TurnstileWidget.tsx`) | **[repo]** |

## 2. Edge protections actually enabled (fill in)

| Control | Enabled? | Setting / ruleset | Verified by / date |
|---|---|---|---|
| DDoS protection (L3/4, L7 managed) | TODO(verify) | TODO(owner) | |
| WAF managed rulesets | TODO(verify) | TODO(owner) | |
| Custom WAF rules | TODO(verify) | TODO(owner) | |
| Edge rate-limiting rules | TODO(verify) | see section 3 | |
| Bot Fight / Super Bot Fight / Bot Management | TODO(verify) | TODO(owner) | |
| "Under Attack" mode runbook | TODO(verify) | TODO(owner) | |
| Vercel Firewall / Attack Challenge (if Vercel is live) | TODO(verify) | TODO(owner) | |
| Alerting on attack/rate-limit events | TODO(verify) | TODO(owner) | |

## 3. Rate limits

**Application layer [repo]**: public Edge Functions limit per client IP through `edge_rate_limit_hit()` (`_shared/http/publicGuard.ts`: `guardPublicRequest`, `enforceRateLimit`). The client IP is stored only as a salted hash prefix. The authoritative list is `docs/security/rate-limit-registry.json`; `scripts/security/rate-limit-synthetic.test.mjs` fails if code and registry drift.

Fail modes: **closed** (limiter down => refuse) for writes/cost-bearing endpoints; **open** (limiter down => serve) for cacheable read-only feeds. Observed in code: several endpoints stack two limiters (`guardPublic` + `enforceRateLimit`); the stricter one is the effective limit. TODO(owner): remove the redundant layer or document why both exist.

Inline and shared limiters (agent-actions, marketing-track, google-booking-server, warranty-register, contact-sales, create-checkout-session) are listed under `inlineLimiters` / `sharedLimiters` in the registry; the test checks that the code still contains the registered limit.

**Client IP derivation:** limits and the IP allow-list are only as strong as the IP source. Functions that still trust the left-most `x-forwarded-for` are tracked in `ipDerivationDebt` (TODO(owner): verify the proxy topology and migrate them; `check-ip-policy` is the highest priority because it gates an allow-list).

**Edge layer**: TODO(verify) rules, e.g. login/OTP paths, `/functions/v1/*` public paths, `/oauth/*`, `/feeds/*`. TODO(owner): thresholds and actions (do not copy numbers from here).

## 4. Bot rules

TODO(owner): which paths require Turnstile; allow-list for good bots (job-board crawlers read `/feeds/*`, `/sitemap-careers.xml`); verified-bot handling; mobile app (Capacitor) exemptions.

## 5. Tests

| Test | What it proves | Run |
|---|---|---|
| `scripts/security/rate-limit-synthetic.test.mjs` | Registry matches code; for every registered limiter: request `limit` passes, `limit+1` => 429 + `Retry-After`, other IP unaffected, limiter outage follows fail mode. In-memory limiter only | `npm run test:scripts:rate-limit` |
| `scripts/security/rate-limit-probe.mjs` | LIVE: trips real limiters on a target you own and expects 429 + `Retry-After`. Staging or agreed window only | `PROBE_BASE_URL=... node scripts/security/rate-limit-probe.mjs --confirm` |
| `.github/workflows/k6-load.yml` | Load/soak behaviour of `api-v1` and webhooks | manual dispatch |

Gaps: the DB function `edge_rate_limit_hit()` and Cloudflare/Vercel rules are not exercised by CI.

## 6. SOC 2 mapping

| Criterion | Control | How this document supports it | Gap |
|---|---|---|---|
| CC6.6 (boundary protection) | NET-01, ACC-05 | Edge protections, rate limits, security headers | Section 2 unverified |
| CC7.1 (detect new threats/vulnerabilities) | NET-01, SDL-01 | Rate-limit/attack alerting | Alerting TODO(verify) |
| CC7.2 (monitor anomalies) | LOG-02 | Limiter events, attack logs | TODO(owner): where events land |
| A1.1 / A1.2 (capacity, environmental protections) | AVL-01, NET-01 | Load tests, fail-open/closed policy | No capacity thresholds documented |

## 7. Review

Owner: TODO(owner). Review every 90 days and after any edge-config change. Next review: TODO(owner).
