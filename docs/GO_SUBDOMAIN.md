# go.vireek.com

Short links from a fixed list (`GO_LINKS` in `src/lib/goRoutes.ts`). Off by default. No pages.

| Request | Result |
|---|---|
| GET/HEAD `/<slug>` in the list | 302, `no-store` |
| `/robots.txt`, icons, `/.well-known/security.txt` | served |
| anything else, every write | 404 |
| over the rate limit (any path) | 429 |

- Destinations: https on vireek.com or a subdomain. The request query is dropped; put UTM tags in the list.
- No cookie, storage, counter or app log. Cloudflare's own request logs still apply (observability is on).
- No sign-in, so no session, consent or push data moves. No sitemap, canonical or Open Graph: there are no pages.
- Existing `/m/:code`, `/r/:code` and `/s/:token` are unchanged.
- Mobile: this host has no app association files, so a short link opens in the browser first (not checked on devices).

## Go live
1. Add links, e.g. `spring: 'https://vireek.com/pricing?utm_source=flyer'`, and run `npx vitest run worker/go-host.test.ts`.
2. Check that rate limit `namespace_id` 1002 is unused in the account.
3. Uncomment the route in `wrangler.jsonc`, deploy, then add `go` to `ENABLED_HOSTS`.

## Rollback
Remove `go` from `ENABLED_HOSTS` and remove the route and custom domain (with only the flag off, the normal site shows).
