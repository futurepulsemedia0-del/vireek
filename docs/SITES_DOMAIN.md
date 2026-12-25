# Separate domain for customer pages

Pages written by customers (`/lp/:slug`, `/book/:slug`) can be served from their own registrable domain, so that
an abusive page cannot damage the reputation or cookie scope of vireek.com. Off by default.
Rules: `src/lib/sitesRoutes.ts`. Worker: `worker/sites.ts`.

## Variables

| Where | Name | Meaning |
| --- | --- | --- |
| Worker | `ENABLED_HOSTS` | must contain `sites` |
| Worker | `SITES_HOST` | the domain. No default |
| Worker | `SITES_MOVE_BOOKING` | `1` moves `/book` links too |
| Worker | `SITES_REDIRECT_STATUS` | `301` after the move has proved stable |
| Worker | `SITES_SUPABASE_ANON_KEY` | public anon key; per-page titles and real 404s |
| Build | `VITE_ENABLED_HOSTS`, `VITE_SITES_HOST`, `VITE_SITES_MOVE_BOOKING` | same values as the Worker |

## Turning it on

1. Register and confirm ownership of the domain. Add it to Cloudflare as a zone.
2. Add `{ "pattern": "<domain>", "custom_domain": true }` and the `www.` entry to `routes` in `wrangler.jsonc`,
   then deploy with `ENABLED_HOSTS` not yet containing `sites`. Every address on the domain answers 404.
3. Set `SITES_HOST` and `SITES_SUPABASE_ANON_KEY`, add `sites` to `ENABLED_HOSTS` and to the build variables,
   rebuild and deploy. Test a published page on the new domain and an old link.
4. Set `SITES_MOVE_BOOKING=1` after checking the Google booking feed and text-back links.
5. After at least two weeks, set `SITES_REDIRECT_STATUS=301`.

## Outside the repository

- Cloudflare: zone, Universal SSL, "Always Use HTTPS"; check that Bot Fight Mode and Web Analytics do not add
  cookies or scripts on this zone.
- Supabase: nothing to add to Auth redirect URLs (nobody signs in on this domain). Check CORS or network
  restrictions, if any were set, allow the new origin.
- Sentry/GlitchTip: add the domain to the allowed domains if that filter is on.
- Search Console: add the property and submit `/sitemap.xml`.
- If the name is not `vireek.app`, add it to `RESERVED_DOMAIN_SUFFIXES` in `src/lib/branding.ts` and
  `supabase/functions/verify-custom-domain/index.ts`, and to the list in the trust-badge SQL with a new migration.

## Subdomain per customer

Not used: pages share one origin and customers cannot add scripts or HTML. If they ever can, give each customer a
subdomain, submit the domain to the Public Suffix List first (slow to add and to undo) and never issue
domain-wide cookies.

## What visitors lose at the move

Browser storage is per origin: cookie choice, theme, language, accessibility settings, the landing visitor id
and stored campaign attribution (30 days) start again. Nobody is signed in there.

## Rollback

Remove `sites` from `ENABLED_HOSTS` and `VITE_ENABLED_HOSTS`, rebuild, deploy. Old addresses serve the pages
again. The new domain answers 404, so links already copied or printed with it stop working: keep the switch on
once such links are in use. A `301` can be cached by browsers for one hour.
