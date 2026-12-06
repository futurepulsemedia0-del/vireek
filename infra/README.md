# Vireek infrastructure inventory and Terraform

Status: **scaffold, nothing applied.** Evidence is a static read of the uploaded repository snapshot
(no dashboards, no DNS, no live accounts). Labels: **Verified** = read in this repo (path given) ·
**Reported** = stated by the owner, not provable from the repo · **[VERIFY]** = check in a
dashboard or vendor docs before relying on it · **[COUNSEL]** = legal question · `TODO(owner)` = you
must supply it.

Read first: [`docs/platform/adr-0001-infrastructure-as-code.md`](../docs/platform/adr-0001-infrastructure-as-code.md) (status PROPOSED,
recommends *not* adopting Terraform yet) and [`docs/adr/production-hosting.md`](../docs/adr/production-hosting.md) (which host serves
`vireek.com` is **undetermined**). This scaffold follows the ADR's constraints for "if revisited"; the ADR sign-off is still an open decision (see the end).

## 1. Inventory of external resources

| # | Resource | Defined today in | Terraform here? | Still manual (dashboard) |
|---|---|---|---|---|
| 1 | **Supabase project** `tagpfcwwxnmsmjneciqh` (ref appears in `vercel.json`) | 885 migration files in `supabase/migrations/`; `supabase/config.toml` (83 `[functions.*]` JWT settings, auth hook); 512 function directories under `supabase/functions` deployed by `.github/workflows/edge-functions.yml`; storage buckets and `pg_cron` jobs created in SQL (Verified) | **Auth URL settings only**, opt-in (`supabase_auth_settings`). Not the project, DB, functions, secrets, buckets, cron | Plan/region/compute, Auth providers + passkey RP ID + redirect list (`docs/AUTH_PASSKEYS_SOCIAL_LOGIN_ALERTS.md`), function secret values, backups/PITR, `pg_cron`/`pg_net` extensions [VERIFY] |
| 2 | **Cloudflare DNS zone** `vireek.com` (Reported) | Nothing in the repo; only `docs/EMAIL_DELIVERABILITY.md` checklist | **Yes — DNS records** (`dns_records`), imported, `prevent_destroy` on every record | Registrar, zone settings, proxy/WAF/cache rules, Email Routing if used [VERIFY] |
| 3 | **Cloudflare Worker** `vireek` + custom domains `vireek.com`, `www.vireek.com` | `wrangler.jsonc`, `worker/index.ts`, `cf-build.sh` (Verified); Git-connected build (Reported) | **No** (would duplicate `wrangler.jsonc`: two writers to one resource) | Workers Builds settings, build variables/secrets [VERIFY] |
| 4 | **Vercel project** | `vercel.json`, `api/win-card.ts`, `.github/workflows/vercel-preview-smoke.yml` (Verified); customer landing domains provisioned at run time through the Vercel API by `landing-domain-verify` / `verify-custom-domain` | **Vireek-owned project domains only**, opt-in (`vercel_domains`, default empty). Customer domains must never be listed | Project, env vars, Git integration, which host is production (undecided) |
| 5 | **Stripe** (plans, prices, webhooks, Payment Links, coupons, meters) | Price ids are Supabase secrets read by `planCatalog.ts` (`STRIPE_PRICE_STARTER/PROFESSIONAL/BUSINESS`, `*_ANNUAL`, `*_LEGACY`, `STRIPE_PRICE_TOPUP_100`, `STRIPE_RESULTS_*`, `STRIPE_WINBACK_COUPON_ID`); `docs/pricing-overhaul-release-checklist.md` | **No** — see §3 | Products, prices, Payment Links, webhook endpoints, Tax settings, meters |
| 6 | **Resend** (transactional email) | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`; `docs/EMAIL_DELIVERABILITY.md` | No provider evaluated. Its **DNS records** (SPF/DKIM/return-path) belong in `dns_records` | Domain verification, API keys |
| 7 | **Mail host** (business mailbox; MX/SPF/DKIM/DMARC) (Reported: Namecheap Private Email) | Not in repo | DNS records only (as #2) | Mailbox, aliases |
| 8 | **Twilio, Vapi, Apple, Google, Plaid and other vendor control planes** | Env var names and callback URLs in code/docs | No | Everything |
| 9 | **Monitoring**: Grafana Cloud, Sentry/GlitchTip, GA4, status page | `ops/grafana/voice-observability.dashboard.json` (imported by hand); probes/SLOs in SQL and edge functions; DSN / measurement-id env vars only | No | Grafana data source + import, Sentry project/alerts, status-page DNS |
| 10 | **GitHub**: repo settings, branch protection, Actions secrets | 32 workflow files in `.github/workflows/` (Verified) | No | Repo/branch settings, secrets |

## 2. What is in `infra/terraform`

| File | Purpose |
|---|---|
| `versions.tf` | Terraform `>= 1.6`; providers `cloudflare/cloudflare ~> 4.40`, `supabase/supabase ~> 1.0`, `vercel/vercel ~> 2.0` — **versions and resource names are [VERIFY]**: nothing could be downloaded or validated in the authoring environment |
| `backend.tf` | Partial `s3` backend (locking required). Values via `backend.hcl` (git-ignored; template: `backend.hcl.example`). **TODO(owner): choose the state backend** |
| `variables.tf` | Credentials are `sensitive`, default `null`, supplied only as `TF_VAR_*`. Resource groups default to empty, so a fresh checkout plans **no changes** |
| `main.tf` | `cloudflare_record.dns` (for_each, `prevent_destroy`), optional `supabase_settings.auth`, optional `vercel_project_domain.this` |
| `terraform.tfvars.example` | Placeholders only. Real values go in `terraform.tfvars` (git-ignored) |

Guard rails, enforced by `scripts/infra/check-infra.mjs` (runs in CI and locally: `npm run infra:check`):

- credential-like variables must be `sensitive = true` with no default; no credential-looking literals in `infra/`;
- no state, plan or real `.tfvars` file in the repo; `.gitignore` must exclude them;
- no workflow may run apply, destroy, import, state commands or `-auto-approve`;
- every DNS record resource keeps `prevent_destroy = true`;
- the validation in `variables.tf` rejects two SPF (`v=spf1`) records on one name.

## 3. Resources deliberately NOT managed

| Resource | Why not |
|---|---|
| Stripe products/prices | Prices are immutable and referenced by id in secrets and by live subscriptions; a change means a new price, a secret update and a pricing review (`pricing-change-control.yml`). The amounts are owner decisions and are not in the repo. Provider maturity **[VERIFY]**. Manage in Stripe; keep the id-to-secret mapping in `docs/pricing-overhaul-release-checklist.md` |
| Supabase project, DB, functions, secrets, buckets, cron | Already declarative through migrations, `config.toml` and CI. A second writer would cause drift; the project ref is also hard-coded in `vercel.json`, `api/win-card.ts`, `public/openapi.json` and customer webhook URLs, so recreating the project is not a recovery path |
| Cloudflare Worker | Duplicates `wrangler.jsonc`; the Vercel→Cloudflare move is in flight (Reported) |
| Customer landing-page domains | Created and verified at run time per customer by edge functions |
| Secret values (Supabase function secrets, vendor keys) | Terraform state would store them. Rotation: `docs/runbooks/secret-rotation.md` |
| Grafana, Sentry, Twilio, Vapi, Resend, Apple, Google, GitHub settings | No provider evaluated; low change rate |

## 4. First use (a person, locally; never CI)

Requires an account that can read the live zone. Prefer a scoped token: Cloudflare token with **Zone:DNS:Edit on this one zone**.

1. Export the live DNS records (dashboard or API) and store the export somewhere access-controlled. `TODO(owner)`
2. `cp backend.hcl.example backend.hcl` and fill it in; `export TF_VAR_cloudflare_api_token=…`
3. In `terraform.tfvars` set `cloudflare_zone_id` and one `dns_records` entry per live record. Keep exactly one SPF record per name. Never publish a record that is not in the export.
4. `terraform init -backend-config=backend.hcl`
5. Import every record: `terraform import 'cloudflare_record.dns["<label>"]' <zone_id>/<record_id>` (import id format **[VERIFY]** for your provider version).
6. `terraform plan` must report **No changes**. If it shows any change, fix the tfvars until it does. Do not apply a non-empty first plan.
7. Only then consider enabling `supabase_auth_settings` (copy the current dashboard values first) or `vercel_domains` (after the hosting decision).

## 5. CI (`.github/workflows/terraform-plan.yml`)

- `validate` (always, no credentials): repo guard + guard tests, `terraform fmt -check`, `init -backend=false`, `validate`.
- `plan` (opt-in): needs repository variable `TF_PLAN_ENABLED=true`, same-repo PRs only, refuses to run without remote state config, uses `-lock=false -detailed-exitcode`, prints the plan to the job summary, deletes local secret files. **No apply step exists.**
- Secrets to create: `TF_CLOUDFLARE_API_TOKEN` (DNS read is enough for planning), `TF_SUPABASE_ACCESS_TOKEN`, `TF_VERCEL_API_TOKEN` (only if those groups are enabled), `TF_BACKEND_HCL` (contents of `backend.hcl`), `TF_TFVARS` (contents of `terraform.tfvars`).

## 6. Open decisions (owner)

- [ ] Sign or reject ADR-0001. This scaffold is inert until DNS is imported with an empty plan. `TODO(owner)`
- [ ] Terraform vs OpenTofu licence position **[COUNSEL]**; pin and verify provider versions **[VERIFY]**.
- [ ] State backend and who may read the state.
- [ ] Which host serves production (`docs/adr/production-hosting.md`) before enabling `vercel_domains`.
- [ ] Whether a staging Supabase project exists (decides whether a second environment is worth the code).
- [ ] Who holds admin on Cloudflare, Supabase, Vercel, GitHub; registrar.
- [ ] Do not describe infrastructure as "change-controlled" in external documents until step 6 of §4 has been done **[COUNSEL]**.
