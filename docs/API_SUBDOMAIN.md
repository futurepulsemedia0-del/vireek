# api.vireek.com

Branded address of the public REST API (`supabase/functions/api-v1`). Off by default.

| Public | Backend |
| --- | --- |
| `GET https://api.vireek.com/v1/{calls,leads,jobs}[/{id}]` | `…/functions/v1/api-v1/…` |
| `GET /openapi.json` | published spec, server URL rewritten |
| `GET /` , `/robots.txt`, icons, `/.well-known/security.txt` | answered by the Worker |

- Auth: `Authorization: Bearer vrk_live_…` only. Cookies are dropped. No session, nothing stored in a browser.
- The old `…supabase.co/functions/v1/api-v1` address stays active. Nothing is redirected.
- Limits: per key and monthly quota in the database (unchanged); per address 1200/min at the edge.
- CORS: exact origins (`src/lib/apiRoutes.ts`), plus `API_ALLOWED_ORIGINS`. The old address still answers `*`.
- IP allowlists: the Worker sends the caller address with `API_PROXY_SECRET`; see `api-v1/proxy.ts`.

## Enable (in this order)

1. `openssl rand -hex 32`
2. `supabase secrets set API_PROXY_SECRET=<value>`, then `supabase functions deploy api-v1 --no-verify-jwt`.
3. `npx wrangler secret put API_PROXY_SECRET` (same value).
4. Make sure no DNS record named `api` exists, uncomment the route in `wrangler.jsonc`, deploy.
5. No challenge, Bot Fight or Access rule may apply to `api.vireek.com`.
6. Add `api` to the Worker var `ENABLED_HOSTS` and verify.
7. Then add `api` to `VITE_ENABLED_HOSTS` and rebuild.

## Verify

```sh
curl -i https://api.vireek.com/v1/calls                                        # 401 JSON
curl -i -H "Authorization: Bearer vrk_test_…" https://api.vireek.com/v1/calls  # 200, X-Vireek-Mode: test
curl -i -X POST https://api.vireek.com/v1/calls                                # 405, no Location
```

With a live key that has an IP allowlist, confirm 200 from a listed address and 403 from another.

## Rollback

Remove `api` from `VITE_ENABLED_HOSTS` (rebuild) and from `ENABLED_HOSTS`. Callers of the new address
get 404 afterwards, so announce it first. The function change is harmless for direct calls.
