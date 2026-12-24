# auth.vireek.com

A redirect-only alias for `https://app.vireek.com/login`. No page, cookie or session lives on this host.
Code: `src/lib/authHost.ts`, registered in `src/lib/hosts.ts`. Off by default.

## Before switching on

1. A full sign-in works on `https://app.vireek.com/login` (password, passkey, magic link, Google, SSO).
2. No DNS record, Supabase custom domain or other service already uses `auth.vireek.com`.
3. Do not add `auth.vireek.com` to Supabase Redirect URLs or passkey origins.

## Option A: Cloudflare Redirect Rules (preferred, no deploy)

DNS: `AAAA`, name `auth`, value `100::`, Proxied.
Rules > Redirect Rules > Single Redirects. Two Dynamic rules, in this order, status 302, Preserve query string on.

Rule 1

    (http.host eq "auth.vireek.com" and http.request.method in {"GET" "HEAD"} and http.request.uri.path in {"/login" "/signup" "/forgot-password" "/reset-password" "/mfa" "/sso-login" "/oauth/authorize" "/robots.txt" "/.well-known/security.txt"})

Target: `concat("https://app.vireek.com", http.request.uri.path)`

Rule 2

    (http.host eq "auth.vireek.com" and http.request.method in {"GET" "HEAD"} and not http.request.uri.path in {"/login" "/signup" "/forgot-password" "/reset-password" "/mfa" "/sso-login" "/oauth/authorize" "/robots.txt" "/.well-known/security.txt"} and not starts_with(http.request.uri.path, "/.well-known/"))

Target: `concat("https://app.vireek.com", "/login")`

Differences from the Worker: `/signup/` goes to `/login`; writes and other `.well-known` paths
fail with a Cloudflare 5xx instead of 404.

## Option B: Worker

1. Set `ENABLED_HOSTS` to include `app` and `auth` (keep existing ids). Confirm it survives a deploy.
2. Only then add the custom domain `auth.vireek.com` to the `vireek` Worker. Attaching it while `auth`
   is off would serve the whole site, sign-in included, on this origin.

## Permanent redirect

Once stable: Option A, change both rules to 301. Option B, set `AUTH_REDIRECT_STATUS=301`.
Browsers cache a 301, so switch only when you do not expect to go back.

## TLS

The apex sends HSTS with `includeSubDomains`. Check that the edge certificate covers `*.vireek.com`.

## Verify

    curl -sI "https://auth.vireek.com/"
    curl -sI "https://auth.vireek.com/signup?ref=a&ref=b"
    curl -sI "https://auth.vireek.com/x/y?z=1"
    curl -sI --path-as-is "https://auth.vireek.com//evil.example"
    curl -s -o /dev/null -L -w '%{num_redirects} %{url_effective}\n' "https://auth.vireek.com/"   # 1, no loop

## Rollback

- Option A: disable both rules.
- Option B: remove the custom domain first, then remove `auth` from `ENABLED_HOSTS`.
