# QUALITY_ROADMAP.md

> اندازه‌ها (S ≈ ≤۲ روز، M ≈ ۱–۲ هفته، L ≈ >۲ هفته، برای یک مهندس) تخمین ساختاری‌اند، نه مبتنی بر عدد Vireek. پس از اجرای audit، ستون «حجم کار» از `QUALITY_AUDIT.md` پر شود.

| موج | کار | اولویت | هزینه | وابستگی | معیار پذیرش (قابل‌اندازه‌گیری) |
|---|---|---|---|---|---|
| **۰ — اندازه‌گیری و ratchet** | اجرای `audit.mjs` روی مخزن؛ ثبت `QUALITY_AUDIT.md` اولیه | P0 | S | – | audit بدون crash؛ `NOT RUN` < ۲۰٪ (build و `--run-scripts` فعال) |
| | `ratchet --init` + workflow در حالت `report` | P0 | S | audit | `.quality/baseline.json` commit؛ job سبز در main |
| | اتصال ESLint/Stylelint در حالت warn | P1 | S | – | annotation روی PR مشاهده می‌شود |
| | اجرای تأییدی اسکریپت‌های موجود (`lint:*`, `check:*`, `a11y:targets`) و ثبت خروجی | P1 | S | – | جدول npm scripts در audit پر است |
| **۱ — P0 ها** | تأیید RLS روی DB واقعی (`relrowsecurity`)، رفع جدول‌های بدون RLS | P0 | M | دسترسی DB | `tables_without_rls_in_migrations`=0 و تأیید DB |
| | Suite جداسازی Tenant (cross-tenant read/write denial) | P0 | M | مورد قبل | ≥۱ تست به‌ازای هر جدول tenant-scoped؛ شبانه سبز |
| | smoke e2e + axe برای ۸ مسیر هسته (تماس ورودی، Dispatch، پرداخت، …) | P0 | M | – | `core_routes_without_test`=0 |
| | پاکسازی ریشه (بازبینی `cleanup-suggested.sh`، افزودن `.gitignore`) | P1 | S | بازبینی انسانی | `root_junk_files`=0 |
| **۲ — RTL/i18n** | Codemod ویژگی‌های فیزیکی → logical (به‌ازای Area) | P1 | L | موج ۰ | `rtl_physical_*` کاهش پیوسته؛ ratchet در block برای کد جدید |
| | توازن کلید زبان‌های launch؛ حذف کلیدهای یتیم | P1 | M | – | `locale_missing_keys`=0 برای en/fa |
| | صفحات بدون `t(` و hardcode (به ترتیب ترافیک) | P1 | L | – | `pages_without_t` ratchet نزولی |
| | Pseudo-locale در CI (G15) | P2 | S | – | job شبانه سبز؛ overflow شناسایی‌شده رفع |
| | جایگزینی فرمت دستی با `Intl.*`/wrapper مرکزی | P2 | M | – | `fmt_*`=0 در کد جدید |
| **۳ — a11y** | `jsx-a11y` به error برای کد جدید؛ رفع alt/label/aria-label | P1 | M | – | G7 مطلق=0 در کد جدید |
| | axe روی همه‌ی مسیرها (شبانه)، `focus-visible`، reduced-motion، forced-colors | P1 | M | موج ۱ | بدون serious/critical؛ `a11y_reduced_motion`>0 |
| | طرح Screen Reader دوره‌ای (فصلی، ۸ سناریو؛ NVDA+Firefox/Chrome، VoiceOver+Safari) | P2 | S | – | چک‌لیست تکمیل‌شده و issueها ثبت |
| **۴ — توکن‌ها** | ratchet فعال؛ codemod `text-[Npx]` → scale؛ hex → semantic | P2 | L | موج ۰ | `text_px`, `hex_colors` نزولی؛ هدف ۰ در Areaهای تکمیل‌شده |
| | `DataTable` به‌جای جدول خام (به ترتیب استفاده) | P2 | L | DataTable کامل | `raw_tables` نزولی |
| | افزایش Story/Visual برای کامپوننت‌های پرکاربرد | P3 | M | – | نسبت stories/components بالا برود (هدف را تیم تعیین کند) |
| **۵ — عملکرد** | Budget + LHCI (warn→block)، تحلیل bundle | P2 | M | build سبز | G10/G11 فعال |
| | split صفحات >۸۰۰ خط + lazy | P2 | M | – | `files_over_800_lines` نزولی؛ chunk اصلی زیر budget |
| | کوئری‌های ریسکی: بررسی با `EXPLAIN`/`pg_stat_statements` سپس index/refactor | P2 | M | دسترسی DB | موارد تأییدشده رفع؛ INFERRED ها رد/تأیید |
| **۶ — حاکمیت** | CODEOWNERS (از `CODEOWNERS.suggested`)، ADR | P3 | S | مالکان | PR بدون مالک merge نمی‌شود |
| | Edge functionهای بدون مالک/فراخوانی: بررسی لاگ ۹۰ روزه → archive | P3 | M | لاگ‌ها | فهرست تأییدشده؛ حذف با ADR |
| | Baseline/Squash migrations (ریسک بالا؛ فقط پس از snapshot و dry-run روی staging) | P3 | L | backup/staging | `supabase db reset` روی baseline = schema فعلی (diff خالی) |
| | Gateها از warn → block مطابق `ci-gates.md` | P1 | S | – | هر Gate مالک و SLA دارد |

## ریسک‌ها و ترتیب
1. موج ۰ باید قبل از هر کار دیگر تمام شود (بدون اندازه‌گیری، پیشرفت قابل‌اثبات نیست).
2. Codemodها به‌ازای Area و در PRهای کوچک؛ هرگز یک PR سراسری.
3. حذف migration/Edge function فقط با تأیید خارج از مخزن (DB/لاگ) — audit فقط کاندید می‌دهد.
