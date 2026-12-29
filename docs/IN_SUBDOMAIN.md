# in.vireek.com

Receives inbound mail only. It has MX records and no website.
How the webhook works (secrets, responses, limits): [inbound-email.md](inbound-email.md).

## Deliberately absent

No entry in `src/lib/hosts.ts`, no Worker route, no `ENABLED_HOSTS` id, no page, favicon, robots.txt,
sitemap, CSP, CORS, cookie or session. Nobody signs in here, so nothing is lost by moving between origins.
Mobile deep links, `.well-known`, PWA and the Chrome extension are not affected.
`worker/inbound-host.test.ts` enforces this.

The switch that turns the domain on is the MX record plus the `INBOUND_EMAIL_DOMAIN` secret.
Without the secret, signed Resend events answer 503 and are retried.

Issued addresses (`<inbound_email_token>[+tag]@in.vireek.com`) must never change.

## Go live

1. Resend → Domains: add `in.vireek.com` for receiving.
2. Cloudflare → DNS: add the MX record exactly as Resend shows it, name `in`, DNS only.
   Remove nothing on the apex. `in` must have no CNAME, and Cloudflare Email Routing must not be enabled for it.
3. Supabase → Edge Functions → Secrets: `INBOUND_EMAIL_DOMAIN`, `RESEND_API_KEY` (full access),
   `RESEND_INBOUND_WEBHOOK_SECRET` (step 5).
4. `supabase functions deploy email-webhook --no-verify-jwt`
5. Resend → Webhooks: `https://<project-ref>.supabase.co/functions/v1/email-webhook`, event `email.received`.
6. Set the build variable `VITE_INBOUND_EMAIL_DOMAIN=in.vireek.com` and redeploy the frontend.

## Verify

```
dig +short MX in.vireek.com      # the Resend target
dig +short CNAME in.vireek.com   # empty
dig +short MX vireek.com         # unchanged
curl -i -X POST https://<project-ref>.supabase.co/functions/v1/email-webhook   # 401
```

Send a mail to a tenant address: it appears once in the inbox. Replay it in Resend: still once.

## Rollback

Disable the webhook in Resend and redeploy the previous `email-webhook`. Keep the MX record so mail is not
bounced; stored mail can be replayed from Resend. No database change is involved.
