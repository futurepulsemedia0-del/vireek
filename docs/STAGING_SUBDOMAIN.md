# staging.vireek.com

Pre-release testing environment. The full architecture and setup are in [STAGING.md](./STAGING.md); this document covers only what differs for the subdomain.

## Owner decision
Recommendation: use a separately registered domain. Running under `vireek.com` carries these risks:
- A page on the subdomain can request a Passkey with an RP ID of `vireek.com`; security then depends on Production strictly verifying the Origin.
- `Domain=.vireek.com` cookies (if they are ever created) will also reach Staging.
- The Staging-specific Cloudflare token must have access to the main `vireek.com` Zone.
- The main domain's HSTS has `includeSubDomains; preload`, so it also covers this subdomain.

TODO(owner): a separate domain or `staging.vireek.com`?

## Switches (off by default)
| Variable (GitHub or `staging/.env.local`) | Value |
| --- | --- |
| `STAGING_HOSTNAME` | `staging.vireek.com` |
| `STAGING_ALLOW_VIREEK_SUBDOMAIN` | `true` (allows Build and Config) |
| `STAGING_ENABLED_HOSTS` | `staging` (without it, the Worker responds with 503) |

`ENABLED_HOSTS` and `VITE_ENABLED_HOSTS` do not change in Production. The main Worker always rejects this Host with a 404.

## Sessions
The Origin and the Supabase project are separate: create a new test account. Production sessions, cookie consent, attribution, Push, browser settings, and Passkeys do not carry over.

## Remaining limitations
- Cloudflare Access covers only the Staging domain. The Supabase project API (`<ref>.supabase.co`) is public: disable sign-ups and do not enter real data.
- Many Edge Functions send `Access-Control-Allow-Origin: *`. This code is shared with Production and was not changed here.
- The outbound guard covers only `fetch` (see the "What the guard covers" section in STAGING.md).

## Rollback
Clear `STAGING_ENABLED_HOSTS` and deploy again. To shut it down immediately: `npx wrangler@4.171.1 delete --name vireek-staging`.
