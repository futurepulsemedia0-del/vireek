# www.vireek.com

`www.vireek.com` is only a second address of `vireek.com`. It has no pages, sign-in or content of its own.

## Behaviour

| `ENABLED_HOSTS` | GET and HEAD | Other methods |
| --- | --- | --- |
| does not list `www` | 301 to `https://vireek.com`, same path and query (`worker/seo-routing.ts`) | unchanged |
| lists `www` | 302, or 301 when `WWW_REDIRECT_STATUS=301` | unchanged |

Pages that moved to another enabled host (legal, trust, careers and so on) are reached in one hop either way.
Writes are not redirected because a redirected POST can turn into a GET. The `vercel.json` proxies such as
`/oauth/token` therefore keep answering on `www`.

## Alternative: Cloudflare Redirect Rule

A Redirect Rule runs before the Worker, so the two settings above have no effect while one is active. It does not
add the headers from `vercel.json`: turn on HSTS for the zone in that case.

## Rollback

Remove `www` from `ENABLED_HOSTS` (the Worker returns to its previous 301), or disable the Redirect Rule.
