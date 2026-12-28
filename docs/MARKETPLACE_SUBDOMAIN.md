# marketplace.vireek.com

The public app directory (`/marketplace`). Off unless `marketplace` is in both `ENABLED_HOSTS` and `VITE_ENABLED_HOSTS`.

## Scope
- Moved: the directory page only.
- Not moved: integration pages (`/integrations/*`), the signed-in agent, automation, labor and lead marketplaces under `/dashboard`, and staff vetting.
- Vetting rules (`docs/marketplace/vetting.md`) and `src/lib/marketplaceVetting.ts` are unchanged.

## URL map (when on)
| Request | Result |
|---|---|
| `marketplace.vireek.com/` | the directory |
| `vireek.com/marketplace`, `integrations.vireek.com/marketplace` | 302 to the marketplace host (query kept) |
| any other page on the marketplace host | 302 to the same path on `vireek.com` |
| writes, `/.well-known/*` | 404 |

One canonical per listing: the directory is here; each first-party listing stays on its integration page. With the host off, `integrations.vireek.com/marketplace` behaves as before. 301 is a later code change, after owner approval.

## Sessions and data
No sign-in, forms or new endpoints, so no CORS or rate-limit change. Submissions are by email. CSP and headers come from `vercel.json`. Per-origin storage is not shared: cookie consent is asked again, preferences and first-touch attribution stored on `vireek.com` are not visible here.

## Before enabling (TODO(owner))
- Confirm `MARKETPLACE_SUBMISSION_EMAIL` in `src/lib/marketplace.ts` is monitored.
- Decide whether to launch with first-party listings only (`PARTNER_LISTINGS` is empty).
- DNS and Worker custom domain.

## Rollback
Remove `marketplace` from both variables, rebuild and redeploy.
