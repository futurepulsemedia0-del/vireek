# Inbound email (`in.vireek.com`)

`in.vireek.com` is a mail-only subdomain. It has MX records and no website, so there is no HTTP route,
Worker host, favicon, robots.txt, sitemap or cookie for it.

```
sender -> MX in.vireek.com -> Resend Inbound -> email.received (signed)
       -> supabase/functions/email-webhook -> Resend "retrieve received email" -> tenant inbox
```

Tenant addresses are `<profiles.inbound_email_token>@in.vireek.com`, optionally with `+tag`
(`+fm`, partner tags, marketplace tags). Issued addresses must never change.

## DNS

Add only what the Resend dashboard shows after you add `in.vireek.com` as a receiving domain.
The MX target depends on the region, so copy it from there.

| Type | Name | Value | Note |
| --- | --- | --- | --- |
| MX | `in` | value from Resend | lowest priority number, DNS only |

Do not change the MX records of `vireek.com` itself. A subdomain must not have both a CNAME and an MX.

## Secrets (Supabase, Edge Functions)

| Name | Value |
| --- | --- |
| `INBOUND_EMAIL_DOMAIN` | `in.vireek.com` |
| `RESEND_API_KEY` | a key allowed to read received emails (a sending-only key cannot) |
| `RESEND_INBOUND_WEBHOOK_SECRET` | signing secret of the inbound webhook |
| `EMAIL_WEBHOOK_SECRET` | only if a custom relay is used |

Frontend build: `VITE_INBOUND_EMAIL_DOMAIN=in.vireek.com`.

## Webhook

URL: `https://<project-ref>.supabase.co/functions/v1/email-webhook`, event: `email.received` only.

## Responses

| Status | Meaning |
| --- | --- |
| 200 | stored, duplicate, or deliberately ignored (unknown alias, inbound disabled) |
| 401 / 429 | authentication failed / too many failed attempts |
| 409 | the same message is being processed; the sender retries |
| 413 | body larger than 5 MB |
| 500 / 503 | temporary failure or missing configuration; the sender retries |

## Limits

- Attachments are not stored.
- Custom relays are deduplicated only when they send `message_id` or a `Message-ID` header.
- Automatic replies are skipped when DMARC fails. The message is still stored.

## Rollback

1. Disable the webhook in Resend. Received mail stays visible in Resend and can be replayed later.
2. Redeploy the previous `email-webhook`.
No database change is involved. Leave the MX record in place so mail is not bounced.
