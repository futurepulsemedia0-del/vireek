# console.vireek.com

A second address of `platform.vireek.com`. It is not a separate console: no pages, sign-in or content.

## Behaviour (Worker)

The redirect is active only when `ENABLED_HOSTS` lists both `platform` and `console`.

| Request | Response |
| --- | --- |
| GET, HEAD | 302 to the same path and query on `platform.vireek.com` (301 when `CONSOLE_REDIRECT_STATUS=301`) |
| `/.well-known/security.txt` | served |
| other `/.well-known/*`, other methods | 404 |

The platform host then applies its own rules, so a page that is not developer documentation makes a second hop.

Attach the domain to the Worker only after both ids are enabled. Before that, the host would serve a copy of the site.

## Alternative: Cloudflare Redirect Rule

A rule needs a proxied DNS record and no Worker domain. It does not check whether the platform host is live, and it
does not add the `vercel.json` headers: enable HSTS for the zone.

## Rollback

Disable the rule, or remove `console` from `ENABLED_HOSTS` **and** detach the domain from the Worker.
