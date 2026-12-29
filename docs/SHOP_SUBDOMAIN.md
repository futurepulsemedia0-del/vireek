# shop.vireek.com

Status: infrastructure only. Off by default, and closed (404) until the catalog is filled.

## Parts
- `src/lib/shopRoutes.ts`: catalog, path rules, page, CSP
- `worker/shop.ts`: handler, called from `worker/index.ts`
- `worker/shop-host.test.ts`: host x path x method tests

## Paths (GET and HEAD only; everything else is 404)
| Path | Catalog empty | Catalog ready |
|---|---|---|
| `/` | 404 | 200 |
| `/sitemap.xml` | 404 | 200 |
| `/robots.txt`, icons, `/.well-known/security.txt` | served (security.txt and icons only if the build ships them) | served |

## Sessions, mobile, data
No sign-in, cookies, storage, scripts or forms, so no session, consent, attribution or push data moves.
There was no earlier /shop path, so there is no redirect. Deep links, app association files, PWA and the
Chrome extension are unaffected. No public input, so there is no CORS header and no rate limiter.
Preview and localhost never match this host.

## Open (TODO(owner))
Store type, title, description, button label, products with real prices and order pages, legal terms for
selling (returns, shipping, tax), product icon and Open Graph image. A checkout on this host is not built.

## Go live
1. Fill `SHOP_CATALOG`, run `npx vitest run worker/shop-host.test.ts`, and update the "ships with a closed catalog" test.
2. Uncomment the route in `wrangler.jsonc` and deploy.
3. In Cloudflare add `shop` to `ENABLED_HOSTS` (keep the existing ids).
4. Check `/`, `/robots.txt`, `/sitemap.xml` and an unknown path (404).

## Rollback
Remove `shop` from `ENABLED_HOSTS`. To remove the address, also remove the route and the custom domain in Cloudflare.
With the flag off but the route still present, the address shows the normal site, so remove both.
