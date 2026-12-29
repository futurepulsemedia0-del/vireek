# community.vireek.com

Off by default. Enabled by listing `community` in `ENABLED_HOSTS` (Worker) and `VITE_ENABLED_HOSTS` (build).

| Path | Access | Indexed |
|---|---|---|
| `/` | public | yes |
| `/forum`, `/forum/:id` | sign-in required | no |
| sign-in screens | public | no |

- `vireek.com/community` redirects here (302; `COMMUNITY_REDIRECT_STATUS=301` after verification).
- The forum stays available at `app/dashboard/community`; same data, same RLS. No migration.
- Rules: `src/lib/communityRoutes.ts`. Tests: `worker/community-host.test.ts`.
- User content is rendered as React text (no raw HTML). Reports use `report_community_content`; staff review stays at `/staff/community-moderation`.

## Session
Storage is per origin, so members sign in again here. Cookie consent, attribution, theme, language and push permission do not carry over.

## Before enabling
1. Cloudflare: add the custom domain `community.vireek.com` to the Worker.
2. Supabase Auth → URL Configuration: add `https://community.vireek.com/**` to Redirect URLs. Keep Site URL.
3. Google sign-in: add the origin to Authorized JavaScript origins (One Tap). Turnstile or similar, if used: add the hostname.
4. If `VITE_APP_HOSTS` is set it must include `vireek.com` or `community.vireek.com`.
5. Set `ENABLED_HOSTS` and `VITE_ENABLED_HOSTS`, rebuild, deploy.

## Open items
- TODO(owner): invite link (`COMMUNITY_INVITE_URL`), community product icon, moderator coverage.
- TODO(owner): rate limit for the public "notify me" insert and for posting and reporting. None exists today.

## Rollback
Remove `community` from both variables and rebuild. A 301 is cached for at most one hour.
