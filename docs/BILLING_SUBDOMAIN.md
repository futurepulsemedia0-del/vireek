# billing.vireek.com

An alias of `https://app.vireek.com/dashboard/billing`. No pages, app, login or content of its own.
Stripe webhooks, return URLs and billing logic are not involved.

| Request on billing.vireek.com | Answer |
| --- | --- |
| `/` | `app.vireek.com/dashboard/billing` |
| `/plans`, `/update-payment`, `/invoices`, `/cancel`, `/offboarding` | the same screen under `/dashboard/billing` |
| `/dashboard/billing/...` (the six screens) | same path on app.vireek.com |
| any query string | kept |

Prerequisite: the app host is live (`app` in `ENABLED_HOSTS` and `VITE_ENABLED_HOSTS`) and you can sign in at
`https://app.vireek.com/dashboard/billing`. Use one of the two options, never both.

## A. Cloudflare Redirect Rules (preferred, no Worker involved)

1. DNS: `AAAA`, name `billing`, content `100::`, Proxied.
2. Rules > Overview > Create rule > Redirect Rule, "Custom filter expression", status 302,
   "Preserve query string" on. Create in this order.

Rule 1, "billing full paths". Target type Dynamic.

    Expression: (http.host eq "billing.vireek.com" and http.request.method in {"GET" "HEAD"} and http.request.uri.path in {"/dashboard/billing" "/dashboard/billing/plans" "/dashboard/billing/update-payment" "/dashboard/billing/invoices" "/dashboard/billing/cancel" "/dashboard/billing/offboarding"})
    Target:     concat("https://app.vireek.com", http.request.uri.path)

Rule 2, "billing short paths". Target type Dynamic.

    Expression: (http.host eq "billing.vireek.com" and http.request.method in {"GET" "HEAD"} and http.request.uri.path in {"/plans" "/update-payment" "/invoices" "/cancel" "/offboarding"})
    Target:     concat("https://app.vireek.com/dashboard/billing", http.request.uri.path)

Rule 3, "billing everything else". Target type Static.

    Expression: (http.host eq "billing.vireek.com" and http.request.method in {"GET" "HEAD"} and not starts_with(http.request.uri.path, "/.well-known/"))
    Target:     https://app.vireek.com/dashboard/billing

Unlike option B, unknown paths (and short paths with a trailing slash) land on the billing overview.
Rollback: disable the three rules, then delete the DNS record.

## B. Worker (`src/lib/billingRoutes.ts`)

1. Worker variable `ENABLED_HOSTS`: add `billing` (keep the existing ids; `app` is required).
   Confirm the value survives a deploy.
2. Add the custom domain `billing.vireek.com` to the `vireek` Worker, and to `routes` in `wrangler.jsonc`.
3. After the host has been stable, set `BILLING_REDIRECT_STATUS=301`.

Unknown paths, writes and `/.well-known/*` answer 404.
Rollback: remove `billing` from `ENABLED_HOSTS`, then remove the custom domain.

## Verify

    curl -sI https://billing.vireek.com/                      # 302 -> app.vireek.com/dashboard/billing
    curl -sI https://billing.vireek.com/plans                 # deep path
    curl -sI "https://billing.vireek.com/?checkout=success"   # query kept
    curl -sI https://billing.vireek.com/nope                  # A: 302 to overview, B: 404
    curl -sIL https://billing.vireek.com/                     # one redirect, then 200

In a private window: open https://billing.vireek.com/plans while signed out, then sign in.
Today the login lands on the dashboard home, not on the billing screen.
