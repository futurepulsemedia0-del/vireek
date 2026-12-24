# security.vireek.com

An alias of `https://trust.vireek.com/security`. No pages, app, login or content of its own.

| Request on security.vireek.com | Answer |
| --- | --- |
| `/`, `/security` | `trust.vireek.com/security` |
| `/whitepaper`, `/security/whitepaper` | `trust.vireek.com/security/whitepaper` |
| any query string | kept |

Prerequisite: `https://trust.vireek.com/security` answers 200. Use one of the two options, never both.

## A. Cloudflare Redirect Rules (preferred, no Worker involved)

1. DNS: `AAAA`, name `security`, content `100::`, Proxied.
2. Rules > Overview > Create rule > Redirect Rule, "Custom filter expression", static target,
   status 302, "Preserve query string" on. Create in this order:

| Rule | Expression | Target |
| --- | --- | --- |
| whitepaper | `(http.host eq "security.vireek.com" and http.request.method in {"GET" "HEAD"} and http.request.uri.path in {"/whitepaper" "/whitepaper/" "/security/whitepaper" "/security/whitepaper/"})` | `https://trust.vireek.com/security/whitepaper` |
| everything else | `(http.host eq "security.vireek.com" and http.request.method in {"GET" "HEAD"} and not starts_with(http.request.uri.path, "/.well-known/"))` | `https://trust.vireek.com/security` |

Unlike option B, unknown paths land on the security page instead of 404.
Rollback: disable both rules, then delete the DNS record.

## B. Worker (`src/lib/securityRoutes.ts`)

1. Worker variable `ENABLED_HOSTS`: add `security` (keep the existing ids; `trust` is required).
   Confirm the value survives a deploy.
2. Add the custom domain `security.vireek.com` to the `vireek` Worker, and to `routes` in `wrangler.jsonc`.
3. After the host has been stable, set `SECURITY_REDIRECT_STATUS=301`.

Unknown paths, writes and `/.well-known/*` answer 404. `security.txt` stays on vireek.com.
Rollback: remove `security` from `ENABLED_HOSTS`, then remove the custom domain.

## Verify

    curl -sI https://security.vireek.com/            # 302 -> https://trust.vireek.com/security
    curl -sI "https://security.vireek.com/?a=1"      # query kept
    curl -sI https://security.vireek.com/whitepaper  # 302 -> .../security/whitepaper
    curl -sIL https://security.vireek.com/           # one redirect, then 200
