# support.vireek.com (help center)

`vireek.com/help` and `/help/:slug` move to `support.vireek.com/` and `/:slug`. Tickets stay in the app
(`/dashboard/support`, `/dashboard/help`) and `/contact` stays on the apex. Off by default.

| Piece | Where |
| --- | --- |
| Host rules (server and client) | `src/lib/hosts.ts` |
| Direct page loads, robots, sitemap, 404 | `worker/index.ts` |
| Navigation inside the app | `src/components/support-host/` |
| Canonical URLs and sitemaps | `src/lib/helpUrl.ts`, `scripts/seo/routes.mjs`, `scripts/seo/build-seo.mjs` |

## Switching on

Both switches must be changed in the same release. They must be real environment variables of the build
(the SEO scripts do not read `.env` files).

1. Add `https://support.vireek.com` to the `CORS_ALLOWED_ORIGINS` Edge Function secret.
2. Cloudflare: add the custom domain to the Worker, both in `wrangler.jsonc`:
   `{ "pattern": "support.vireek.com", "custom_domain": true }`
3. Build variable `VITE_ENABLED_HOSTS=support` (`app,support` if `app` is already on).
4. Worker variable `ENABLED_HOSTS` with the same value. Deploy.

Verify:

```
curl -I https://support.vireek.com/            # 200, no X-Robots-Tag
curl -I https://vireek.com/help                # 302 to https://support.vireek.com/
curl https://support.vireek.com/sitemap.xml    # support.vireek.com URLs only
curl -I https://support.vireek.com/nope        # 404
```

Add the host to Google Search Console and submit its sitemap. Change the redirect from 302 to 301
(`worker/index.ts`) only after it has been stable; apply that to the `/help` move alone.

## What visitors lose on the new origin

Browser storage is per origin: the cookie choice is asked again, and theme, language, recent searches and
push permission start fresh. A signed-in customer appears signed out on the help host; "Log in" goes to
`vireek.com`, where the session still exists. No token is copied between hosts.

## Rollback

Remove `support` from both variables and rebuild. The redirect is a `no-store` 302, so it stops at once.
Keep the DNS record and redirect old links by hand if search engines already indexed the new URLs.
