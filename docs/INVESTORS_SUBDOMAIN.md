# investors.vireek.com

Off by default. Closed until the owner approves (`INVESTORS_APPROVAL` in `src/lib/investorsRoutes.ts`).

## Behaviour with `investors` enabled and approved
| Request (GET, HEAD) | Result |
|---|---|
| `vireek.com/investors`, `www.vireek.com/investors` | 302 to `investors.vireek.com/` (301 with `INVESTORS_REDIRECT_STATUS=301`) |
| `/`, `/sitemap.xml`, `/robots.txt` on the host | 200 |
| `/favicon*`, `/.well-known/security.txt` | served if the build ships them |
| anything else, and every write | 404 |

Enabled but not approved: the host answers 404 and the page on vireek.com does not move.

## Page
The text comes from the `/investors` entry in `src/lib/infoPages.ts`, rendered without the site header,
footer, scripts, forms or cookies. No session, consent, attribution or push data is read or moved on this host.
Visitors sign in nowhere. Cookie consent and attribution stored for vireek.com are not visible here.
Deep links, app association files, PWA and the Chrome extension are unaffected (not checked on devices).
No public input: no CORS header and no rate limiter.

## Go live
1. Get counsel to write the legal notice; fill `INVESTORS_APPROVAL`; update the "unapproved by default" test.
2. Uncomment the route in `wrangler.jsonc` and deploy.
3. Add `investors` to `ENABLED_HOSTS` (Worker) and `VITE_ENABLED_HOSTS` (build), keeping existing ids; rebuild.
4. Check the redirect, `/`, `/sitemap.xml`, the apex sitemap and an unknown path.

## Rollback
Remove `investors` from both variables and rebuild. Remove the route and custom domain in Cloudflare.
