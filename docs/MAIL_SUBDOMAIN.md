# mail.vireek.com: transactional sending domain

`mail.vireek.com` sends Vireek's transactional mail through Resend. It is not a website and has no inbox.
Code: `supabase/functions/_shared/mail/sender.ts`. General SPF/DKIM/DMARC notes: [EMAIL_DELIVERABILITY.md](EMAIL_DELIVERABILITY.md).

## Behaviour
| Secrets | Result |
|---|---|
| none | Exactly as before |
| `MAIL_FROM_EMAIL` + `MAIL_REPLY_TO` + `MAIL_STREAMS` | Listed streams send from `mail.vireek.com`; display names are kept; missing Reply-To becomes `MAIL_REPLY_TO` |
| From or Reply-To invalid | Nothing moves; the function logs `mail_subdomain_misconfigured` |

Tenant sender domains, a separate `AUDIT_EMAIL_FROM` and existing Reply-To values are never changed.

## 1. Before anything
- [ ] TODO(owner): choose the reply mailbox. It must really receive mail today. Send it a test from an outside account.
- [ ] Check that no tenant claimed a platform domain (Supabase SQL editor):

```sql
select user_id, sender_domain, domain_status, resend_domain_id
from email_settings
where lower(sender_domain) = 'vireek.com' or lower(sender_domain) like '%.vireek.com';
```
If a row appears, check that domain in Resend **before** removing anything: the in-app "remove domain" also deletes it in Resend.

## 2. Resend
- [ ] Domains: add `mail.vireek.com` (your plan may limit the number of domains; tenant domains share this account).
- [ ] Copy every record Resend shows (SPF, DKIM, return-path MX). Do not type values from memory or from another guide.
- [ ] If `RESEND_API_KEY` is restricted to one domain, create a key that may send from both during the move.

## 3. Cloudflare DNS
- [ ] Add each record with the exact name, type, value and priority from Resend. Any CNAME: "DNS only".
- [ ] One SPF TXT per name. Do not touch the MX records of `vireek.com` (they receive your mail).
- [ ] Wait until Resend shows **Verified**.
- [ ] `_dmarc.mail.vireek.com` TXT: `v=DMARC1; p=none; rua=mailto:TODO(owner); adkim=s; aspf=r`
      (if the `rua` mailbox is on another domain, that domain must publish a DMARC report authorisation record).

## 4. Supabase (staged)
Deploy the functions of a stage **before** adding its stream. A function that was not redeployed keeps sending as before.

```bash
supabase secrets set MAIL_FROM_EMAIL="no-reply@mail.vireek.com" MAIL_REPLY_TO="<reply mailbox>"
supabase secrets set MAIL_STREAMS="contact-sales"
```

| Stage | Add to `MAIL_STREAMS` | Why this order |
|---|---|---|
| 1 | `contact-sales` | Goes to your own team |
| 2 | `trust-subscribe,team-invite,blog-newsletter` | Low volume |
| 3 | `talent-network,change-calendar,subprocessor-notice,status-notify,shadow-digest,analytics-digest,executive-report,scheduled-reports,money-recovered,value-scoreboard,results-plan,audit` | Reports and notices |
| 4 | `inbox,auto-reply,lead-marketplace,portal` | Customer conversations: test replies carefully |
| 5 | `notify,billing` | Core transactional |
| 6 | `email-campaigns` | Highest volume, last |

Each value replaces the whole list, so keep earlier streams. `*` means all.
Ramp volume gradually: a new domain has no sending reputation. Do not change these secrets while a campaign is sending
(a retried request with the same idempotency key but a new body can be rejected).

After each stage, in Gmail "Show original": `SPF`, `DKIM`, `DMARC` = PASS, From is on `mail.vireek.com`, and pressing Reply targets your mailbox.

## 5. Optional: answer HTTPS on the host
Not needed to send mail. Only if `https://mail.vireek.com` should redirect to the website:
1. Add `{ "pattern": "mail.vireek.com", "custom_domain": true }` to `routes` in `wrangler.jsonc` and deploy.
2. Set the Worker variable `ENABLED_HOSTS` to include `mail` (keep existing ids, e.g. `app,mail`), and confirm it survives the next deploy.

It then redirects `/` to `https://vireek.com/`, serves `robots.txt`, the favicons and `security.txt`, and returns 404 for everything else, all `noindex`.

## What this host does not have
No pages, so no title, description, canonical, Open Graph or sitemap. No sign-in, cookies, storage or push, so users lose nothing.
No deep links, `.well-known` app files, PWA or extension changes. No public input, so no new CORS rule or rate limit.
Preview and localhost are unaffected.

## Rollback
1. `supabase secrets unset MAIL_STREAMS` (new invocations send as before).
2. Optional web host: remove `mail` from `ENABLED_HOSTS`.
3. Keep the DNS records: mail already delivered is still checked against the DKIM key.
