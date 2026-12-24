# محیط Staging

## معماری
- Repository و کد Backend همان Production است؛ پروژه‌ی Supabase، Secretها و Worker جدا هستند.
- Worker جدا با نام `vireek-staging` و ورودی `worker/staging.ts`. تنظیم آن از `npm run staging:config` ساخته می‌شود و `workers_dev` و `preview_urls` خاموش‌اند.
- خاموش به‌صورت پیش‌فرض: CI فقط وقتی `STAGING_DEPLOY_ENABLED=true` باشد اجرا می‌شود و Worker بدون `DEPLOY_ENV=staging` پاسخ 503 می‌دهد.
- `src/lib/hosts.ts` مدخل تازه‌ای نگرفت: آن رجیستری زیردامنه‌های ثابت `vireek.com` است، اما دامنه‌ی Staging قابل تنظیم و جداست. Staging مثل Preview یک Origin واحد است و `ENABLED_HOSTS` ندارد.
- گارد خروجی در کپی موقت همه‌ی Edge Functionها تزریق می‌شود. کد Production آن را Import نمی‌کند.

## آنچه گارد پوشش می‌دهد و نمی‌دهد
- هر `fetch` به‌صورت پیش‌فرض رد می‌شود؛ SMS، تماس و ایمیل فقط به فهرست مجاز می‌روند.
- پوشش نمی‌دهد: ماژول‌هایی که از `fetch` استفاده نمی‌کنند (`web-push`، `ssh2`، `postgres`، `node:http2`)، TwiML پاسخ‌داده‌شده به تماس ورودی، و Redirect از یک Host مجاز.
- ایمیل و SMSِ خود Supabase Auth از داخل Dashboard ارسال می‌شود و باید همان‌جا محدود شود.

## ورود و نشست
Origin و پروژه‌ی Supabase جدا هستند: کاربر حساب آزمایشی تازه می‌سازد و وارد می‌شود. نشست، رضایت Cookie، Attribution، اشتراک Push، تنظیمات ذخیره‌شده در مرورگر و Passkeyهای Production منتقل نمی‌شوند.
Passkey در Production با RP ID برابر `vireek.com` بدون تغییر می‌ماند؛ پروژه‌ی Staging باید RP ID دامنه‌ی خودش را داشته باشد.

## SEO و موبایل
- همه‌ی پاسخ‌ها `noindex`، `robots.txt` برابر `Disallow: /` و بدون sitemap.
- title با پیشوند `[Staging]`؛ canonical و Open Graph به همین Host.
- `apple-app-site-association` و `assetlinks.json` پاسخ 404 می‌دهند؛ Deep Link اپ‌ها به Staging وصل نمی‌شود.
- PWA نصب‌شده «(Staging)» نام دارد. Chrome Extension تغییر نکرده است.
- صفحات Prerender نمی‌شوند (Shell تک‌صفحه‌ای)، پس URL ناموجود 200 می‌گیرد، نه 404.
- MCP/OAuth بیرونی پشت Access کار نمی‌کند.

## راه‌اندازی (قدم‌به‌قدم)
1. **Supabase:** پروژه‌ی تازه بسازید. برای ۵۵۱ Function پلن Free (سقف ۱۰۰) کافی نیست؛ Pro لازم است.
2. **Schema بدون داده:** با پروژه‌ی Production لینک‌شده فقط Schema را بگیرید: `supabase db dump --linked -f staging-schema.sql` و آن را در پروژه‌ی Staging اجرا کنید. `--data-only` هرگز. `supabase db push` را توصیه نمی‌کنم، چون CI خود مخزن بازپخش تمیز Migrationها را تضمین نمی‌کند.
3. Extensionها، Bucketهای Storage، Triggerهای schema `auth` و Cronها در این Dump کامل نیستند؛ موارد لازم را دستی بسازید. Cron و Vault از Production کپی نشود. اگر از `app.settings.edge_function_base_url` استفاده می‌کنید، آدرس Staging بدهید.
4. **Auth:** Site URL و Redirect URLها = دامنه‌ی Staging. Passkey RP ID و Origin = همان دامنه. ثبت‌نام عمومی را ببندید یا محدود کنید. SMTP/SMS واقعی تنظیم نکنید.
5. **Cloudflare DNS:** دامنه‌ی Staging را به‌صورت Zone اضافه کنید (Custom Domain رکورد را خودش می‌سازد).
6. **Access:** پیش از اولین Deploy یک Self-hosted application برای کل دامنه با Policy فقط ایمیل‌های تیم بسازید؛ Team domain و AUD را بردارید.
7. **GitHub:** Environment با نام `staging` (محدود به شاخه‌ی `staging`).
   - Variables در سطح Environment: `STAGING_HOSTNAME`, `STAGING_PROJECT_REF`, `STAGING_SUPABASE_ANON_KEY`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`
   - Variable در سطح Repository (چون شرط Job پیش از Environment بررسی می‌شود): `STAGING_DEPLOY_ENABLED`
   - Secrets: `STAGING_SUPABASE_ACCESS_TOKEN`, `STAGING_CLOUDFLARE_API_TOKEN`, `STAGING_CLOUDFLARE_ACCOUNT_ID`
   - توکن Supabase دسترسی حساب کاربر را دارد؛ برای جداسازی واقعی، کاربر یا سازمان جدا برای Staging بسازید. توکن Cloudflare را به Zone و حساب Staging محدود کنید.
8. **Secretها:** `staging/supabase.secrets.env.example` را کپی و پر کنید، سپس `npm run staging:secrets`. Service key خود Supabase به‌صورت خودکار در Functionها هست.
9. **سرویس‌های بیرونی:** فقط کلید Test: Stripe (Webhook تازه روی آدرس Functionهای Staging)، شماره‌ی آزمایشی Twilio/Vapi، Sandbox برای QuickBooks/Gusto. بقیه‌ی Sandboxها را یکی‌یکی بررسی کنید.
10. Deploy: Push روی شاخه‌ی `staging`.

## بررسی پس از Deploy
- [ ] بدون ورود Access هیچ صفحه‌ای باز نمی‌شود.
- [ ] در DevTools هیچ درخواستی به `tagpfcwwxnmsmjneciqh` یا `vireek.com` نمی‌رود.
- [ ] SMS/ایمیل به شماره‌ی خارج از فهرست در لاگ با `[staging-guard] blocked` رد می‌شود.
- [ ] ساخت حساب، ورود و یک پرداخت Test موفق است.

## Rollback
- توقف Deploy: `STAGING_DEPLOY_ENABLED=false`.
- Worker: `npx wrangler@4.171.1 rollback --name vireek-staging` یا حذف کامل با `npx wrangler@4.171.1 delete --name vireek-staging`.
- Functionها: Deploy دوباره‌ی commit قبلی؛ یا Pause پروژه‌ی Staging.
- کد: Revert همان commit. Production به هیچ فایل Staging وابسته نیست.
