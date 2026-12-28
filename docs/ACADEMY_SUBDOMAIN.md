# academy.vireek.com

Public video lessons. Off unless `academy` is in both `ENABLED_HOSTS` (Worker) and `VITE_ENABLED_HOSTS` (build).

## URL map
| Request | Result |
|---|---|
| `academy.vireek.com/` | the `/academy` page |
| `vireek.com/academy` | 302 to the academy host (query kept) |
| `vireek.com/academy?track=1` | stays: signed-in progress |
| `vireek.com/academy/certificate` | unchanged |
| `academy.vireek.com/certificate`, `/academy/certificate` | 302 to the apex certificate |
| writes, `/.well-known/*` | 404 |

Rules: `src/lib/academyRoutes.ts`. The redirect is a temporary 302; making it 301 is a later code change, after owner approval.

## Sessions and data
- No sign-in on this origin; no token in URL or cookie. Progress (`academy_progress`) and badges stay server-side, untouched.
- A signed-in user who opens `vireek.com/academy` directly lands on the public host and clicks "Continue with your Vireek account".
- Per-origin storage is not shared: cookie consent is asked again, and theme/language preferences start at their defaults.
- No new write endpoint, so no CORS or rate-limit change. CSP and security headers come from `vercel.json`.

## Before enabling (TODO(owner))
- Replace the seven `REPLACE_ME_*` video URLs in `src/lib/academy.ts`.
- DNS and Worker custom domain for `academy.vireek.com`.
- Check `/academy?track=1` with the `app` host on: sessions then live on `app.vireek.com`, which does not serve `/academy` (existing behaviour, decide separately).

## Rollback
Remove `academy` from both variables, rebuild and redeploy.
