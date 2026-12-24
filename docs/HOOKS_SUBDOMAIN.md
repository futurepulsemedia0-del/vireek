# hooks.vireek.com: stable webhook addresses

A forwarder in the Cloudflare Worker (`worker/hooks.ts`) to the Supabase Edge Functions. It has no pages.
Route table: `src/lib/hooksRoutes.ts`. Off until `hooks` is listed in `ENABLED_HOSTS`.

## Rules
- A published `/v1/...` path never changes meaning.
- Registered `*.supabase.co` webhooks are not moved. Both addresses reach the same function.
- The body, query string and signature headers pass unchanged. Signatures and tokens are still checked by the function.
- `sms-webhook` and `phone-payment-webhook` are not exposed: Twilio signs the exact URL stored in one secret.
- A new public webhook needs one line in `HOOK_ROUTES` and a function deployed with `--no-verify-jwt`.

## Enable (in this order)
1. Cloudflare: turn Bot Fight Mode off for the zone (it cannot be skipped by a rule), or use Super Bot Fight Mode
   with a Skip rule for `http.host eq "hooks.vireek.com"`. Make sure no challenge rule matches this host.
2. Cloudflare Workers Logs: enable query-string redaction.
3. Set the Worker variable `ENABLED_HOSTS` to include `hooks` (keep existing ids) and confirm it survives a deploy.
4. Add `{ "pattern": "hooks.vireek.com", "custom_domain": true }` to `routes` in `wrangler.jsonc` and deploy.
5. Verify (below). Only then set `VITE_ENABLED_HOSTS` (production build) and, for new Telegram connections,
   `supabase secrets set HOOKS_PUBLIC_BASE_URL=https://hooks.vireek.com` and redeploy `dm-connect`.

## Verify
```bash
curl -si -X POST https://hooks.vireek.com/v1/stripe -d '{}'     # the function's own rejection, not a 404 or an HTML challenge
curl -si https://hooks.vireek.com/v1/stripe                     # 405
curl -si -X POST https://hooks.vireek.com/v1/nothing            # 404
```

## Rollback
Remove `hooks` from `ENABLED_HOSTS` only if nothing has been registered on this host. Once a provider points
here, fix forward or first re-point that provider to the Supabase URL: switching the host off breaks delivery.
The secret, the build variable and the DNS route can be removed after that.

## Limits
- Functions see the Worker's IP, not the provider's. Only the failed-authentication limit in `email-webhook`
  depends on it (one shared bucket for requests through this host).
- The Worker forwards to the production project named in `vercel.json`. Do not enable this in staging builds.
- The rate limit (1200 per minute per route and client, per Cloudflare location) is approximate and fails open.
