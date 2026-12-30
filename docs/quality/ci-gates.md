# ci-gates.md — دروازه‌های کیفیت Vireek (Dashboard؛ Sidebar و Overview خارج از دامنه)

> آستانه‌ها **پیشنهاد** هستند و باید پس از اولین اجرای `scripts/audit.mjs` روی مخزن واقعی با baseline تنظیم شوند. هیچ عددِ Vireek در این فایل ادعا نشده است.

## مدل مرحله‌ای (Warn → Block)
| موج | `QUALITY_MODE` | رفتار | مدت پیشنهادی |
|---|---|---|---|
| W0 | `report` | فقط اندازه‌گیری و آپلود artifact؛ هیچ چیز fail نمی‌شود. `ratchet --init` | هفته ۱ |
| W1 | `warn` | annotation روی PR؛ ESLint `warn`؛ ratchet فقط هشدار | هفته ۲–۳ |
| W2 | `block` برای **کد جدید** | ratchet بلاک می‌کند (هیچ شمارنده‌ای نباید بالا برود)؛ ESLint `error` فقط روی فایل‌های تغییرکرده | هفته ۴–۸ |
| W3 | `block` مطلق | آستانه‌ی absolute برای Gateهای کوچک (RLS، alt، label، کلید ترجمه‌ی زبان‌های launch) | پس از رسیدن شمارنده به صفر |

قانون اضطرار: اگر Gate تیم را فلج کرد، مالک Gate می‌تواند `QUALITY_MODE=warn` را با یک PR/تنظیم متغیر ریپو برگرداند (ثبت ADR کوتاه الزامی).

## فهرست Gateها
| ID | چه چیزی | آستانه (W2→W3) | کجا اجرا | زمان | ابزار / متریک | رفع‌کننده |
|---|---|---|---|---|---|---|
| G1 | بدهی توکن: `text-[Npx]`، hex، رنگ خام، shadow/radius دلخواه | ratchet → 0 در کد جدید | PR | <1 دقیقه | `text_px`, `hex_colors`, `raw_palette`, `arb_shadow`, `arb_radius` + ESLint `no-restricted-syntax` | مالک Area (CODEOWNERS) |
| G2 | RTL: ویژگی‌های فیزیکی (ml/mr/pl/pr/left/right/border-l/r/text-left) | ratchet → 0 | PR | <1 دقیقه | `rtl_*`, Stylelint `property-disallowed-list` | مالک Area |
| G3 | آیکون‌های جهت‌دار بدون flip | ratchet | PR | <1 دقیقه | `rtl_dir_icons` + ESLint `ImportSpecifier` | Design-systems |
| G4 | i18n: توازن کلید بین زبان‌ها | زبان‌های launch (en/fa): missing=0 (block)؛ بقیه warn | PR | <1 دقیقه | `locale_missing_keys`, `locale-matrix.csv` | مالک namespace |
| G5 | i18n: متن hardcode، صفحه بدون `t(` | ratchet | PR | <1 دقیقه | `hardcoded_*`, `pages_without_t`, `i18next/no-literal-string` | مالک Area |
| G6 | فرمت دستی پول/تاریخ/ساعت | ratchet → 0 | PR | <1 دقیقه | `fmt_*` (استفاده از `Intl.*`) | مالک Area |
| G7 | a11y ایستا: `div onClick`، img بدون alt، input بدون label، آیکون‌دکمه بدون نام | block مطلق = 0 در کد جدید | PR | ESLint ~1 دقیقه | `jsx-a11y`, `a11y_*` | نویسنده‌ی PR |
| G8 | a11y پویا: axe روی ۸ مسیر هسته × (en, fa, pseudo-rtl) | 0 violation (serious/critical) | PR (مسیرهای هسته) + شبانه (همه) | ~5–10 دقیقه | `scripts/axe-core-routes.spec.template.ts` | مالک مسیر |
| G9 | Target size ≥24px | `npm run a11y:targets` پاس | PR | طبق اسکریپت | اسکریپت موجود پروژه | Design-systems |
| G10 | Bundle budget | JS کل gz و بزرگ‌ترین chunk: baseline +5% (warn) سپس block | PR | build ~3–6 دقیقه | `audit.mjs --build` (`build_*`) | مالک Area |
| G11 | Lighthouse CI | LCP ≤2.5s (warn)، CLS ≤0.1 (error)، a11y ≥0.95 (error)، TBT ≤300ms (warn) | PR روی preview + شبانه | ~8 دقیقه | `configs/lighthouserc.json` | Perf owner |
| G12 | پوشش مسیر هسته | `core_routes_without_test` ratchet → 0 | PR | <1 دقیقه | `route-test-map.csv` | مالک Area |
| G13 | RLS / جداسازی Tenant | `tables_without_rls_in_migrations`=0 (block) + suite cross-tenant (pgTAP/Playwright) | PR (SQL) + شبانه | 2–10 دقیقه | audit + `supabase test db` | Backend |
| G14 | حاکمیت مخزن: فایل ناخواسته ریشه، CODEOWNERS، `.gitignore` | `root_junk_files`=0 (block پس از پاکسازی) | PR | <1 دقیقه | `root_junk_files` | Platform |
| G15 | Pseudo-locale (+۴۰٪ طول و RTL) | بدون overflow/axe violation در مسیرهای هسته | شبانه | ~10 دقیقه | `scripts/pseudo-locale.mjs` | Frontend |
| G16 | Feature flags بدون مالک/تاریخ | `npm run lint:flags` پاس | PR | پروژه | اسکریپت موجود | مالک flag |
| G17 | Edge functionهای بدون فراخوانی (احتمالاً مرده) | فقط گزارش هفتگی (هرگز block) | هفتگی | ~1 دقیقه | `edge_fn_unreferenced` + لاگ فراخوانی | Backend |
| G18 | Query ریسکی (`select *`، N+1، FK بدون index) | ratchet | PR | <1 دقیقه | `select_star`, `n_plus_one_candidates`, `fk_cols_without_index` | Backend |

## پیکربندی Budget عملکرد (پیشنهاد؛ پس از اندازه‌گیری baseline تنظیم شود)
- LCP ≤ 2.5s (p75، Lab=median 3 run)، INP ≤ 200ms (فقط RUM/field؛ در Lab با TBT ≤ 300ms تقریب زده می‌شود)، CLS ≤ 0.1
- `resource-summary:script:size` ≤ 350 KB (gz منتقل‌شده؛ مقدار اولیه را از baseline بگیرید)، کل ≤ 1.5 MB
- فایل‌های دارای >۸۰۰ خط: ratchet (`files_over_800_lines`)

## نکات اجرا
- Gateهای G1–G7، G12، G14، G16–G18 به DB/شبکه نیاز ندارند؛ G10/G11 به build؛ G8/G13/G15 به مرورگر/DB محلی.
- همه‌ی Gateها `continue-on-error` هستند مگر `QUALITY_MODE=block` (`.github/workflows/quality-gates.yml`).
- هر Gate مالک و SLA رفع دارد: warn پس از ۲ هفته بدون روند نزولی ratchet → ارتقا به block برای کد جدید.
