# pay.vireek.com

Customer payment pages. Off until the owner turns it on.

| Old (vireek.com) | New (pay.vireek.com) |
|---|---|
| `/pay/<token>` | `/<token>` |
| `/pay-share/<token>` | `/share/<token>` |
| `/pay-result` | `/result` |

Code: `src/lib/payRoutes.ts` (routing, head, CSP), `worker/index.ts`, `src/components/PayHostGate.tsx`,
`supabase/functions/_shared/payments/payLinks.ts` (links in SMS, email and Stripe return URLs).

## Switches
| Name | Where | Value |
|---|---|---|
| `ENABLED_HOSTS` | Cloudflare Worker variable | add `pay` (comma separated) |
| `VITE_ENABLED_HOSTS` | build environment | add `pay` |
| `PAY_ORIGIN` | Supabase edge secret | `https://pay.vireek.com` |

## Turn on, in this order
1. Merge and deploy with all three switches unchanged. Old pages keep working on vireek.com.
2. Deploy the edge functions: `create-payment-request public-payment payment-plan-pay mcp-server invoice-split-email membership-lifecycle-agent membership-join-checkout stripe-dispute-webhook stripe-payment-webhook pay-by-bank-reconcile payment-plan-webhook recurring-jobs-cron`.
3. Stripe Dashboard > Settings > Payment method domains: add `pay.vireek.com`, in test mode and live mode. If Apple Pay asks for a file, save the one Stripe gives you as `public/.well-known/apple-developer-merchantid-domain-association` (TODO(owner): not in the repository) and redeploy.
4. Uncomment the `pay.vireek.com` route in `wrangler.jsonc`, set `VITE_ENABLED_HOSTS` and `ENABLED_HOSTS`, deploy.
5. Check `https://pay.vireek.com/`, then open one real payment link in test mode and pay with card `4242 4242 4242 4242`, and once with `4000 0025 0000 3155` (3-D Secure) to confirm the return to `/result`.
6. Set `PAY_ORIGIN`. New messages now carry pay.vireek.com links.
7. Add a Cloudflare rate limiting rule for the Supabase functions if they are proxied through your zone; they are not by default. Tokens are 256-bit random values, so guessing them is not practical.

## Redirect status
The Worker answers 302 with `Cache-Control: no-store`. Change to 301 only after the host has been stable for a few weeks; browsers cache a 301 and it cannot be recalled.

## Sessions and storage
Payment pages need no sign-in; the token in the URL is the credential. pay.vireek.com has its own empty storage, so a
language or theme chosen on vireek.com does not carry over. Language follows the browser and can be changed on the page.
Theme follows the product default (light). No service worker, analytics, chat or consent banner runs there.

## Rollback
1. Remove the `PAY_ORIGIN` secret (new links go back to vireek.com).
2. Remove `pay` from `ENABLED_HOSTS` and `VITE_ENABLED_HOSTS` and redeploy (old pages stop redirecting).
3. **Keep the DNS record and route.** Links already sent to pay.vireek.com still open there.

## Open items
- TODO(owner): native legal review of `renewConsent` in `src/locales/*/payPages.json`.
- Messages from the payment provider and edge functions (error text) are still English.
