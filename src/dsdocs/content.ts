/** Bilingual copy for /dashboard/design-system. Each cell is [en, fa]; other languages fall back to English. */
export type L = readonly [string, string];
export type Row = readonly L[];

export const SECTIONS = ['overview', 'foundations', 'components', 'patterns', 'content', 'a11y', 'anti', 'migration', 'process', 'states', 'risks', 'findings', 'plan', 'scorecard'] as const;
export type SectionId = (typeof SECTIONS)[number];

export const TITLES: Record<SectionId, L> = {
  overview: ['Overview', 'نمای کلی'], foundations: ['Foundations', 'مبانی'], components: ['Components', 'اجزا'],
  patterns: ['Patterns', 'الگوها'], content: ['Content', 'محتوا'], a11y: ['Accessibility', 'دسترس‌پذیری'],
  anti: ['Anti-patterns', 'ضدالگوها'], migration: ['Migration', 'مهاجرت'], process: ['Process', 'فرایند'],
  states: ['States', 'وضعیت‌ها'], risks: ['Risks', 'ریسک‌ها'], findings: ['Findings table', 'جدول یافته‌ها'],
  plan: ['Specs', 'مشخصات'], scorecard: ['Scorecard', 'کارنامه'],
};

export const UI = {
  title: ['Design system', 'سیستم طراحی'],
  lead: ['Tokens, components, patterns and rules for Vireek. Counts are read from the source code.', 'توکن‌ها، اجزا، الگوها و قواعد Vireek. شمارش‌ها از کد منبع خوانده می‌شوند.'],
  search: ['Search components', 'جستجوی اجزا'], copy: ['Copy code', 'کپی کد'], results: ['results', 'نتیجه'],
  none: ['No components match. Clear the search or filter.', 'جزئی پیدا نشد. جستجو یا فیلتر را پاک کنید.'],
  clear: ['Clear', 'پاک کردن'], all: ['All', 'همه'], noTest: ['No test', 'بدون تست'], noStory: ['No story', 'بدون story'], unused: ['Not imported', 'استفاده‌نشده'],
  yes: ['Yes', 'بله'], no: ['No', 'خیر'], pass: ['Pass', 'قبول'], fail: ['Fail', 'رد'], notRun: ['Not run', 'اجرا نشده'],
  disclaimer: ['Sarah may make mistakes; check important items.', 'Sarah ممکن است اشتباه کند؛ موارد مهم را بررسی کنید.'],
  sections: ['Sections', 'بخش‌ها'], checks: ['Live checks', 'بررسی‌های زنده'], close: ['Close', 'بستن'],
} satisfies Record<string, L>;

/** name, files that compose it (verified by model.test.ts). */
export const PATTERNS: readonly (readonly [L, readonly string[]])[] = [
  [['Data table', 'جدول داده'], ['components/ui/DataTable', 'components/Skeleton']],
  [['Filters and saved views', 'فیلتر و نماها'], ['components/SavedViewsBar', 'components/DateRangeFilter', 'components/SortSelect']],
  [['Form', 'فرم'], ['components/ui/Input', 'components/ui/Select', 'components/ui/Checkbox', 'components/ui/Switch', 'components/ui/Button']],
  [['Page header', 'سرصفحه'], ['components/ui/PageHeader', 'components/ui/BackButton']],
  [['Command menu', 'منوی فرمان'], ['components/CommandPalette', 'components/GlobalSearchPalette']],
  [['Empty state', 'وضعیت خالی'], ['components/EmptyState', 'components/ui/EmptyNote']],
  [['Error state', 'وضعیت خطا'], ['components/ErrorBoundary']],
  [['Loading', 'بارگذاری'], ['components/Skeleton', 'components/ui/MiniLoader', 'components/RouteLoader']],
  [['Notifications', 'اعلان‌ها'], ['components/NotificationBell']],
  [['Confirm destructive', 'تأیید عمل مخرب'], ['components/ConfirmDialog']],
  [['Permission denied', 'نبود دسترسی'], ['components/AccessDenied', 'components/ProtectedRoute']],
  [['Settings group', 'گروه تنظیمات'], ['components/ui/Panel', 'components/ui/Switch']],
  [['Keyboard shortcuts', 'میان‌برها'], ['components/KeyboardShortcutsModal']],
  [['Plan limit', 'محدودیت پلن'], ['components/PlanLimitDialog', 'components/PlanFeatureGate']],
  [['Record page', 'صفحه‌ی رکورد'], ['components/ui/BackButton', 'components/ui/PageHeader', 'components/ui/Panel']],
  [['Peek panel', 'پنل پیش‌نمایش'], ['components/feedback/FeedbackJobDrawer', 'components/closeout/CloseoutCaseDrawer']],
  [['Undo', 'واگرد'], ['contexts/UndoContext']],
  [['Chart grammar', 'دستور زبان نمودار'], ['components/ui/VizPatterns']],
  [['Bulk action bar', 'نوار عملیات گروهی'], ['components/bulk/BulkActionBar', 'hooks/useBulkTable']],
  [['Offline and stale', 'آفلاین و کهنه'], ['components/system/NetworkStatusStrip']],
  [['Search results', 'نتایج جستجو'], ['components/HelpSearch', 'components/GlobalSearchPalette']],
];

export const DECIDE: L = ['Needs a decision before anything else? Confirm dialog. Editing one record while keeping the list? Side panel. Multi-step work on a phone? Bottom sheet. Long form? Drawer.', 'پیش از هر کار تصمیم لازم است؟ پنجره‌ی تأیید. ویرایش یک رکورد با حفظ فهرست؟ پنل کناری. کار چندمرحله‌ای روی موبایل؟ برگه‌ی پایین. فرم بلند؟ کشو.'];

export const RULES_COPY: readonly (readonly [L, L, L])[] = [
  [['Error', 'خطا'], ['Something went wrong.', 'مشکلی پیش آمد.'], ['Payment failed. The card was declined. Try another card.', 'پرداخت انجام نشد. کارت رد شد. کارت دیگری امتحان کنید.']],
  [['Empty', 'خالی'], ['No data.', 'داده‌ای نیست.'], ['No jobs today. New calls Sarah books will appear here.', 'امروز کاری نیست. تماس‌هایی که Sarah رزرو کند اینجا می‌آید.']],
  [['AI output', 'خروجی AI'], ['Sarah says so.', 'Sarah این را می‌گوید.'], ['Estimated from your last 90 days of calls.', 'تخمین بر پایه‌ی تماس‌های ۹۰ روز اخیر شما.']],
];

export const GLOSSARY: readonly (readonly [string, L])[] = [
  ['Job', ['One scheduled visit for a customer', 'یک مراجعه‌ی زمان‌بندی‌شده برای مشتری']], ['Dispatcher', ['Assigns jobs to technicians', 'کارها را به تکنسین‌ها می‌سپارد']],
  ['CSR', ['Customer service rep who handles calls', 'نماینده‌ی پشتیبانی تماس‌ها']], ['Handoff', ['Sarah passes a call to a human', 'واگذاری تماس از Sarah به انسان']],
  ['Emergency', ['Live call needing action now', 'تماس زنده که اقدام فوری می‌خواهد']], ['Location', ['One branch with its own timezone', 'یک شعبه با منطقه‌ی زمانی خودش']],
  ['Estimate', ['A price quote before work starts', 'برآورد قیمت پیش از شروع کار']], ['Token', ['A named design value', 'مقدار طراحی نام‌گذاری‌شده']],
  ['Primitive', ['A base component in components/ui', 'جزء پایه در components/ui']], ['Peek', ['Side preview of a record', 'پیش‌نمایش کناری رکورد']],
  ['Density', ['Row height setting', 'تنظیم ارتفاع ردیف']], ['Provenance', ['What an AI result was built from', 'منشأ نتیجه‌ی AI']],
  ['Activity', ['Log of who did what, including AI agents', 'گزارش این‌که چه کسی چه کرد، از جمله عامل‌های AI']], ['Audience', ['Who a screen is for', 'مخاطب صفحه']],
  ['Entitlement', ['A module the plan includes', 'ماژولی که پلن شامل می‌شود']], ['Feature flag', ['Switch that hides unfinished work', 'کلید پنهان‌کردن کار ناتمام']],
  ['Permission', ['One allowed action', 'یک عمل مجاز']], ['Skeleton', ['Fixed-height loading placeholder', 'جای‌نگه‌دار بارگذاری با ارتفاع ثابت']],
  ['Stale', ['Data older than its sync window', 'داده‌ی قدیمی‌تر از بازه‌ی همگام‌سازی']], ['Measured', ['Counted from real events', 'شمرده‌شده از رویدادهای واقعی']],
  ['Estimated', ['Predicted by a model', 'پیش‌بینی مدل']], ['Live', ['Call in progress; the Iris dot', 'تماس جاری؛ نقطه‌ی Iris']],
  ['Logical property', ['CSS that flips for RTL', 'ویژگی CSS که در راست‌به‌چپ برمی‌گردد']], ['Command menu', ['One searchable list of actions', 'فهرست قابل‌جستجوی عملیات']],
  ['Undo', ['Reverses the last action for a short time', 'برگرداندن آخرین عمل تا مدت کوتاه']], ['Bulk action', ['One action on many rows', 'یک عمل روی چند ردیف']],
  ['Sync', ['Copying data between systems', 'رونوشت داده بین سامانه‌ها']], ['Retry', ['Run a failed request again', 'اجرای دوباره‌ی درخواست ناموفق']],
  ['Breakpoint', ['Width where layout changes', 'عرضی که چیدمان تغییر می‌کند']], ['Redline', ['Spec with sizes and tokens', 'مشخصات اندازه و توکن']],
  ['ADR', ['Short record of a decision', 'سند کوتاه تصمیم']], ['Changelog', ['Changes per version', 'تغییرات هر نسخه']],
  ['Deprecated', ['Works, scheduled for removal', 'کار می‌کند ولی حذف خواهد شد']], ['Beta', ['Usable, API may change', 'قابل‌استفاده، با احتمال تغییر API']],
  ['Stable', ['Safe to depend on', 'قابل‌اتکا']], ['Virtualization', ['Drawing only visible rows', 'کشیدن فقط ردیف‌های دیده‌شده']],
  ['Reduced motion', ['OS setting that cuts animation', 'تنظیم سیستم برای کاهش حرکت']], ['Forced colors', ['High-contrast mode on Windows', 'حالت کنتراست بالای ویندوز']],
  ['Preset role', ['Owner, technician, dispatcher, CSR', 'مالک، تکنسین، توزیع‌کننده، نماینده']], ['Peek panel', ['Side preview that keeps the list', 'پیش‌نمایش کناری با حفظ فهرست']],
  ['Recipe', ['Shared class string for an interaction state', 'رشته‌کلاس مشترک برای حالت تعامل']], ['Orb', ['Sarah’s waveform mark', 'نشان موج صدای Sarah']],
];

const rows = (a: readonly (readonly [string, string, string, string, string?, string?])[]) => a;
export const ANTI = ([
  ['Raw hex in a component', 'رنگ hex خام', 'text-[#RRGGBB]', 'text-accent-text'],
  ['Gradient as decoration', 'گرادیان تزئینی', 'bg-gradient-to-r', 'bg-bg-secondary'],
  ['Emoji as icon', 'ایموجی به‌جای آیکن', '👍', '<ThumbsUp aria-hidden />'],
  ['Iris on a normal button', 'رنگ Iris روی دکمه‌ی عادی', 'tone="cta" everywhere', 'Iris = live / AI only'],
  ['Identical icon cards', 'کارت‌های یکسان', '4 × icon card', '<DataTable />'],
  ['Text under 12px', 'متن زیر ۱۲ پیکسل', 'text-[10px]', 'text-xs'],
  ['Animating size', 'انیمیشن اندازه', 'transition-all', 'transform, opacity'],
  ['Two command menus', 'دو منوی فرمان', 'Palette + Search', 'One command menu'],
  ['Vague error', 'خطای مبهم', 'Something went wrong', 'Card declined. Try another card.'],
  ['Same empty text everywhere', 'متن خالی تکراری', 'No data', 'Why it is empty + next step'],
  ['Fake progress', 'پیشرفت ساختگی', 'Spinner at 73%', '<MiniLoader />'],
  ['Physical side in RTL', 'چپ/راست در RTL', 'ml-4', 'ms-4'],
  ['Heavy shadow', 'سایه‌ی سنگین', 'large drop shadow on a panel', '<Panel />'],
  ['Glass effect', 'افکت شیشه‌ای', 'backdrop-blur', 'bg-surface-overlay'],
  ['Mixed icon styles', 'آیکن توپر و خطی قاطی', 'filled + outline', 'lucide only'],
  ['Colour-only status', 'وضعیت فقط با رنگ', 'red dot', '<StatusDot label="Failed" />'],
  ['Placeholder as label', 'placeholder به‌جای برچسب', 'placeholder="Email"', '<Input label="Email" />'],
  ['Small touch target', 'هدف لمسی کوچک', '28px button', '44px on coarse pointers'],
  ['Rule hidden in tooltip', 'قانون پنهان در tooltip', 'title="Required"', 'helperText'],
  ['Focus lost after modal', 'گم‌شدن فوکوس', 'close → body', 'close → trigger'],
  ['Placeholder content', 'متن ساختگی', 'Lorem ipsum', 'Real content'],
  ['Unlabelled number', 'عدد بی‌توضیح', '87%', '87% answered, last 7 days'],
  ['Confirm everything', 'تأیید برای همه‌چیز', 'Dialog on Save', 'Confirm destructive only'],
  ['AI answer without source', 'پاسخ AI بی‌منبع', 'bare claim', 'provenance + Estimated'],
] as const).map(([en, fa, bad, good]) => ({ name: [en, fa] as L, bad, good }));

export const STATES: readonly Row[] = rows([
  ['Initial', 'اولیه', 'Nothing loaded yet', 'هنوز چیزی بار نشده'], ['Loading', 'بارگذاری', 'Request in flight', 'درخواست در راه'],
  ['Skeleton', 'اسکلت', 'Fixed-height placeholder', 'جای‌نگه‌دار ثابت'], ['Success', 'موفق', 'Data ready', 'داده آماده'],
  ['Empty', 'خالی', 'Nothing created yet', 'هنوز چیزی ساخته نشده'], ['Filtered empty', 'خالی با فیلتر', 'Filters hide everything', 'فیلتر همه را پنهان کرده'],
  ['No search results', 'بدون نتیجه', 'Query matches nothing', 'عبارت چیزی نیافت'], ['Error', 'خطا', 'Request failed', 'درخواست ناموفق'],
  ['Partial data', 'داده‌ی ناقص', 'One source failed', 'یک منبع ناموفق'], ['Stale', 'کهنه', 'Older than sync window', 'قدیمی‌تر از بازه‌ی همگام‌سازی'],
  ['Offline', 'آفلاین', 'No network', 'بدون شبکه'], ['Permission denied', 'بدون مجوز', 'Role lacks access', 'نقش دسترسی ندارد'],
  ['Unauthorized', 'واردنشده', 'Not signed in', 'وارد نشده'], ['Session expired', 'نشست منقضی', 'Token timed out', 'توکن منقضی شده'],
  ['Syncing', 'همگام‌سازی', 'Background upload', 'ارسال در پس‌زمینه'], ['Refreshing', 'تازه‌سازی', 'Manual reload', 'بارگذاری دستی'],
  ['Rate limited', 'محدودیت نرخ', 'Too many requests', 'درخواست زیاد'], ['Timeout', 'اتمام مهلت', 'Too slow', 'پاسخ کند'],
  ['Retry', 'تلاش دوباره', 'Second attempt running', 'تلاش دوم در حال اجرا'], ['Data conflict', 'تداخل داده', 'Someone saved first', 'کسی زودتر ذخیره کرده'],
]).map(([a, b, c, d], i) => [[a, b], [c, d], ([
  ['Show skeleton after 150ms', 'پس از ۱۵۰ms اسکلت'], ['One loader, keep old data', 'یک لودر، حفظ داده‌ی قبلی'], ['No layout shift', 'بدون جابه‌جایی'], ['Primary action', 'اقدام اصلی'],
  ['Create the first item', 'ساخت اولین مورد'], ['Clear filters', 'پاک‌کردن فیلتر'], ['Edit the query', 'ویرایش عبارت'], ['Say why, then retry', 'علت و تلاش دوباره'],
  ['Show the rest, retry that part', 'نمایش بقیه، تلاش برای آن بخش'], ['Show last sync, refresh', 'زمان آخرین همگام‌سازی و تازه‌سازی'], ['Read-only, retry on reconnect', 'فقط‌خواندنی تا اتصال'], ['Say who can grant it', 'بگو چه کسی می‌دهد'],
  ['Sign in', 'ورود'], ['Sign in, keep the draft', 'ورود با حفظ پیش‌نویس'], ['Status text, no blocking', 'متن وضعیت بدون قفل'], ['Keep content, small loader', 'حفظ محتوا، لودر کوچک'],
  ['Show wait time, retry', 'زمان انتظار و تلاش'], ['Retry or continue manually', 'تلاش یا ادامه‌ی دستی'], ['Lock repeat clicks', 'قفل کلیک تکراری'], ['Compare, keep mine or theirs', 'مقایسه و انتخاب نسخه'],
] as const)[i] as unknown as L]);

export const A11Y: readonly Row[] = [
  [['Contrast', 'کنتراست'], ['Text 4.5:1, UI and graphics 3:1', 'متن ۴٫۵:۱، رابط و گرافیک ۳:۱']], [['Focus', 'فوکوس'], ['.focus-ring, never removed', '‎.focus-ring هرگز حذف نشود']],
  [['Targets', 'اهداف'], ['44px on touch', '۴۴ پیکسل در لمس']], [['Colour alone', 'فقط رنگ'], ['Status = shape + text', 'وضعیت = شکل + متن']],
  [['Reduced motion', 'کاهش حرکت'], ['Fade or nothing', 'محو یا بدون حرکت']], [['Forced colors', 'رنگ‌های اجباری'], ['Borders stay visible', 'حاشیه‌ها دیده شوند']],
  [['Landmarks', 'نشانه‌های صفحه'], ['banner, nav, main, skip link', 'banner، nav، main و پیوند پرش']],
  [['Zoom', 'بزرگ‌نمایی'], ['200% without horizontal scroll', '۲۰۰٪ بدون اسکرول افقی']], [['Keyboard', 'صفحه‌کلید'], ['Tab, Esc, / search, Alt+D checks', 'Tab، Esc، / جستجو، Alt+D بررسی‌ها']],
];

export const RISKS: readonly Row[] = [
  [['Docs fall behind code', 'عقب‌ماندن مستند از کد'], ['High', 'زیاد'], ['High', 'زیاد'], ['Inventory is generated from source', 'فهرست از کد ساخته می‌شود'], ['ds:inventory:check fails', 'رد شدن ds:inventory:check']],
  [['Nobody finds it', 'کسی پیدایش نمی‌کند'], ['Medium', 'متوسط'], ['High', 'زیاد'], ['Sidebar entry and / shortcut', 'ورودی منو و میان‌بر /'], ['People ask where the rules are', 'پرسیدن جای قواعد']],
  [['Rules too strict, bypassed', 'قواعد سخت و دورزده'], ['Medium', 'متوسط'], ['Medium', 'متوسط'], ['Written exception with expiry', 'استثنای مکتوب با انقضا'], ['Raw hex count goes up', 'افزایش hex خام']],
  [['Two sources of truth', 'دو منبع حقیقت'], ['High', 'زیاد'], ['High', 'زیاد'], ['Tokens and components imported live', 'توکن و اجزا زنده import می‌شوند'], ['Docs and UI disagree', 'اختلاف مستند و رابط']],
  [['No owner for upkeep', 'نبود مسئول نگهداری'], ['Medium', 'متوسط'], ['High', 'زیاد'], ['Name an owner before merge', 'تعیین مسئول پیش از ادغام'], ['Components without tests grow', 'رشد اجزای بدون تست']],
  [['Partial counts read as exact', 'دقیق‌پنداشتن شمارش تقریبی'], ['Medium', 'متوسط'], ['Medium', 'متوسط'], ['Counts are text patterns, stated here', 'شمارش بر پایه‌ی الگوی متن است'], ['Questions in review', 'پرسش در بازبینی']],
  [['RTL ignored in new parts', 'نادیده‌گرفتن RTL'], ['Medium', 'متوسط'], ['Medium', 'متوسط'], ['Physical utilities are counted', 'کلاس‌های چپ/راست شمرده می‌شوند'], ['Physical count goes up', 'افزایش شمارش چپ/راست']],
  [['Contrast regresses', 'افت کنتراست'], ['Low', 'کم'], ['High', 'زیاد'], ['Unit test on token pairs', 'تست روی جفت توکن‌ها'], ['A pair fails', 'رد شدن یک جفت']],
  [['Migration stalls', 'توقف مهاجرت'], ['Medium', 'متوسط'], ['Medium', 'متوسط'], ['Watch counts per release', 'پایش شمارش هر انتشار'], ['Count does not fall', 'کم نشدن شمارش']],
  [['Deprecated parts stay in use', 'ماندن اجزای منسوخ'], ['Medium', 'متوسط'], ['Medium', 'متوسط'], ['Remove after callers migrate', 'حذف پس از مهاجرت'], ['Imports of old parts', 'import اجزای قدیمی']],
];

export const PROCESS: readonly Row[] = [
  [['Propose', 'پیشنهاد'], ['Write the use case, overlap check and RTL plan.', 'کاربرد، بررسی هم‌پوشانی و برنامه‌ی RTL را بنویسید.']],
  [['Before merge', 'پیش از ادغام'], ['Tokens only, all states, RTL, dark, keyboard, test.', 'فقط توکن، همه‌ی وضعیت‌ها، RTL، تیره، صفحه‌کلید، تست.']],
  [['Deprecate', 'منسوخ‌کردن'], ['Mark it, migrate callers, then remove.', 'علامت بزنید، مصرف‌کننده‌ها را منتقل کنید، سپس حذف.']],
];

export const DECISIONS: readonly Row[] = [
  [['Teal is brand and primary action', 'Teal رنگ برند و اقدام اصلی'], ['One clear action colour', 'یک رنگ روشن برای اقدام'], ['Brand changes', 'تغییر برند']],
  [['Iris means live or AI only', 'Iris فقط زنده یا AI'], ['Keeps the signal rare', 'کمیاب ماندن نشانه'], ['Brand changes', 'تغییر برند']],
  [['Source Serif 4 for reading', 'Source Serif 4 برای متن'], ['Matches fonts.css', 'مطابق fonts.css'], ['Font system changes', 'تغییر فونت']],
  [['One table component', 'یک جزء جدول'], ['Sorting and RTL solved once', 'حل مرتب‌سازی و RTL در یک جا'], ['A need it cannot meet', 'نیازی که پوشش نمی‌دهد']],
  [['Interaction states in one file', 'حالت‌های تعامل در یک فایل'], ['No copied class strings', 'بدون کپی کلاس‌ها'], ['New surface kind', 'نوع سطح تازه']],
  [['Contrast computed, not claimed', 'کنتراست محاسبه‌ای'], ['Proof over claims', 'اثبات به‌جای ادعا'], ['Token format changes', 'تغییر قالب توکن']],
  [['Status is dot plus text', 'وضعیت = نقطه و متن'], ['Works without colour', 'بدون رنگ هم خواناست'], ['Never', 'هرگز']],
  [['Touch targets 44px', 'اهداف لمسی ۴۴'], ['Use on site visits', 'استفاده در محل کار'], ['Dense desktop need', 'نیاز فشرده‌ی دسکتاپ']],
  [['Orb shape differs per state', 'شکل Orb در هر حالت متفاوت'], ['Readable without colour', 'بدون رنگ هم خواناست'], ['Orb is redrawn', 'طراحی مجدد Orb']],
  [['Docs visible to staff only', 'مستند فقط برای کارکنان'], ['Shows internal debt', 'بدهی داخلی را نشان می‌دهد'], ['A public docs site', 'سایت عمومی مستندات']],
];

export const MOTION: readonly (readonly [L, string, string, L])[] = [
  [['Hover and press', 'بازخورد لمس'], 'transform, opacity', '120ms', ['Opacity only', 'فقط شفافیت']],
  [['Dropdown and tooltip', 'منوی کشویی و راهنما'], 'transform, opacity', '120ms', ['No movement', 'بدون حرکت']],
  [['Drawer and sheet', 'کشو و برگه'], 'transform', '240ms', ['Instant', 'فوری']],
  [['Fade swap', 'تعویض محو'], 'opacity', '240ms', ['Instant', 'فوری']],
  [['Bar fill', 'پرشدن نوار'], 'transform', '240ms', ['Final value', 'مقدار نهایی']],
  [['Waveform loop', 'حلقه‌ی موج'], 'transform', '1200ms', ['Static', 'ثابت']],
];

export const SPECS: readonly (readonly [L, string])[] = [
  [['Radius', 'گردی'], 'rounded-full'], [['Height xs / sm', 'ارتفاع xs / sm'], '32 / 40px (44px touch)'], [['Height md / lg', 'ارتفاع md / lg'], '48 / 52px'],
  [['Padding sm', 'فاصله‌ی داخلی sm'], 'px-4 py-2.5'], [['Icon gap', 'فاصله‌ی آیکن'], 'gap-2'], [['Text', 'متن'], 'text-sm, font-medium'], [['Focus', 'فوکوس'], '.focus-ring'],
  [['Primary fill / text', 'رنگ اصلی و متن'], 'bg-accent-fill / text-on-accent'], [['Disabled', 'غیرفعال'], 'opacity-50, cursor-not-allowed'],
];

/** Column headers, headings and small labels. */
export const H = {
  foreground: ['Foreground', 'پیش‌زمینه'], background: ['Background', 'پس‌زمینه'], ratio: ['Ratio', 'نسبت'], min: ['Min', 'حداقل'], status: ['Status', 'وضعیت'],
  contrast: ['Contrast', 'کنتراست'], tokens: ['Color tokens', 'توکن‌های رنگ'], type: ['Type', 'تایپوگرافی'], name: ['Name', 'نام'], size: ['Size', 'اندازه'],
  lineHeight: ['Line height', 'ارتفاع خط'], role: ['Role', 'کاربرد'], spacing: ['Spacing and radius', 'فاصله و گردی'], motion: ['Motion', 'حرکت'],
  element: ['Element', 'عنصر'], property: ['Property', 'ویژگی'], duration: ['Duration', 'مدت'], easing: ['Easing', 'منحنی'], reduced: ['Reduced motion', 'کاهش حرکت'],
  playground: ['Button playground', 'آزمایشگاه دکمه'], variant: ['Variant', 'گونه'], loading: ['Loading', 'در حال بارگذاری'], save: ['Save changes', 'ذخیره‌ی تغییرات'], disabled: ['Disabled', 'غیرفعال'],
  importedBy: ['Imported by', 'تعداد import'], test: ['Test', 'تست'], path: ['Path', 'مسیر'], pattern: ['Pattern', 'الگو'], composed: ['Composed of', 'ساخته‌شده از'], decide: ['Dialog, drawer or panel?', 'پنجره، کشو یا پنل؟'],
  glossary: ['Glossary', 'واژه‌نامه'], term: ['Term', 'واژه'], definition: ['Definition', 'تعریف'], formats: ['Number and date formats', 'قالب عدد و تاریخ'], check: ['Check', 'بررسی'], rule: ['Rule', 'قاعده'],
  count: ['Count', 'تعداد'], share: ['Share', 'سهم'], scanned: ['files scanned', 'فایل بررسی شد'], file: ['File', 'فایل'], line: ['Line', 'خط'],
  decisions: ['Decisions', 'تصمیم‌ها'], decision: ['Decision', 'تصمیم'], reason: ['Reason', 'دلیل'], revisit: ['Revisit if', 'بازنگری اگر'],
  state: ['State', 'وضعیت'], cause: ['Cause', 'علت'], next: ['Next action', 'اقدام بعدی'],
  failure: ['Failure', 'شکست'], chance: ['Chance', 'احتمال'], impact: ['Impact', 'اثر'], prevention: ['Prevention', 'پیشگیری'], signal: ['Early signal', 'نشانه‌ی زودهنگام'], judgment: ['Chance and impact are judgments, not measurements.', 'احتمال و اثر قضاوت‌اند، نه اندازه‌گیری.'],
  redline: ['Button redline', 'مشخصات دکمه'], part: ['Part', 'بخش'], value: ['Value', 'مقدار'], fileMap: ['File map', 'نقشه‌ی فایل‌ها'], duty: ['Duty', 'وظیفه'], rollout: ['Rollout', 'انتشار'], testPlan: ['Test plan', 'برنامه‌ی تست'],
  ideas: ['Three ideas, one site', 'سه ایده، یک سایت'], evidence: ['Evidence', 'شاهد'], notBuilt: ['Not built', 'ساخته نشده'],
  evaluated: ['of evaluated checks pass', 'از بررسی‌های انجام‌شده قبول‌اند'], unevaluated: ['not evaluated', 'ارزیابی‌نشده'],
} satisfies Record<string, L>;

export const IDEAS: readonly (readonly [string, L])[] = [
  ['Reference (Polaris)', ['Foundations, then components, then patterns. Taken: structure.', 'مبانی، سپس اجزا، سپس الگوها. برداشت: ساختار.']],
  ['Playground (Radix)', ['Live props and copyable code. Taken: instant feedback.', 'ویژگی زنده و کد قابل‌کپی. برداشت: بازخورد فوری.']],
  ['Decisions (Linear)', ['Terse rules and anti-patterns. Taken: brevity.', 'قواعد کوتاه و ضدالگوها. برداشت: ایجاز.']],
];

export const ORB_COPY: Record<string, readonly [L, L]> = {
  idle: [['Ready', 'آماده'], ['Low dome', 'گنبد کوتاه']], listening: [['Listening', 'در حال شنیدن'], ['High sides, low centre', 'کناره‌ها بلند، میان کوتاه']],
  thinking: [['Thinking', 'در حال فکر'], ['Rising steps', 'پله‌ی بالارونده']], speaking: [['Speaking', 'در حال صحبت'], ['Tall dome', 'گنبد بلند']],
  handoff: [['Handing off', 'در حال واگذاری'], ['Falling steps', 'پله‌ی پایین‌رونده']], emergency: [['Emergency', 'اضطراری'], ['Flat wall, live emergencies only', 'دیوار صاف، فقط اضطرار زنده']],
  offline: [['Offline', 'آفلاین'], ['Flat line', 'خط صاف']],
};

export const TYPE_ROLES_FA: Record<string, string> = {
  eyebrow: 'سرعنوان کوچک', caption: 'توضیح و برچسب ریز', small: 'متن پیش‌فرض داشبورد', body: 'متن اصلی', lead: 'متن مقدمه',
  h4: 'تیتر سطح ۴', h3: 'تیتر سطح ۳', h2: 'تیتر سطح ۲', h1: 'تیتر صفحه', display: 'تیتر نمایشی', 'display-lg': 'تیتر نمایشی بزرگ',
};

export const RULE_LABELS_FA: Record<string, string> = {
  'text-px': 'اندازه‌ی متن پیکسلی دلخواه', 'hex-class': 'رنگ hex خام در کلاس', physical: 'کلاس چپ/راست فیزیکی', 'raw-table': 'جدول خام بیرون از DataTable',
  'z-arbitrary': 'z-index دلخواه', radius: 'گردی دلخواه', duration: 'مدت دلخواه', 'transition-all': 'استفاده از transition-all', blur: 'تاری پس‌زمینه', gradient: 'گرادیان Tailwind',
};

export const SOURCES: readonly (readonly [string, L])[] = [
  ['scripts/color/palette.mjs', ['Token source', 'منبع توکن‌ها']], ['src/styles/color-law.css', ['Final colour overrides', 'بازنویسی نهایی رنگ‌ها']],
  ['src/components/ui/', ['Primitives', 'اجزای پایه']], ['src/lib/ui/interaction.ts', ['Interaction states', 'حالت‌های تعامل']],
  ['scripts/type/type-scale.mjs', ['Type scale', 'مقیاس تایپ']], ['scripts/dsdocs/build-inventory.mjs', ['Component and debt counts', 'شمارش اجزا و بدهی']],
  ['src/dsdocs/', ['Docs content and views', 'محتوا و نمای مستندات']], ['src/pages/DesignSystemDocsPage.tsx', ['Page shell', 'پوسته‌ی صفحه']],
];

export const ROLLOUT: readonly Row[] = [
  [['Ship', 'انتشار'], ['Staff only, behind StaffRoute.', 'فقط کارکنان، پشت StaffRoute.']],
  [['Accept', 'پذیرش'], ['A new engineer finds the right component in 30 seconds.', 'مهندس تازه‌وارد در ۳۰ ثانیه جزء درست را پیدا کند.']],
  [['Roll back', 'بازگشت'], ['Remove the route and the menu item. No database change.', 'حذف مسیر و آیتم منو. بدون تغییر پایگاه داده.']],
];

export const TEST_PLAN: readonly (readonly [string, L])[] = [
  ['npx vitest run src/dsdocs', ['Model, content and page tests', 'تست مدل، محتوا و صفحه']], ['npm run ds:inventory:check', ['Inventory freshness', 'تازگی فهرست']],
  ['npm run lint:design', ['Design rules', 'قواعد طراحی']], ['npm run a11y:targets:check', ['Touch targets', 'اهداف لمسی']], ['npm run test:motion', ['Reduced motion', 'کاهش حرکت']],
  ['npm run typecheck && npm run build', ['Types and production build', 'نوع‌ها و build']],
];
