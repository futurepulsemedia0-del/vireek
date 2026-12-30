const FA: Record<string, string> = {
  'Locked features': 'امکانات قفل', Usage: 'مصرف', Plans: 'پلن‌ها', Trial: 'دوره‌ی آزمایشی',
  'Team seats': 'کاربران تیم', Locations: 'لوکیشن‌ها', 'Phone numbers': 'شماره‌های تلفن', 'Concurrent calls': 'تماس‌های هم‌زمان', 'Texts this month': 'پیامک این ماه', 'Call minutes': 'دقیقه‌ی تماس', Unlimited: 'نامحدود',
  'Message copied. Send it to your account owner.': 'پیام کپی شد. آن را برای مالک حساب بفرستید.',
  'Could not copy. Please ask your account owner directly.': 'کپی نشد. مستقیم از مالک حساب درخواست کنید.',
  'Hi, I need {feature}. It is included in the {plan} plan. Could you upgrade our account?': 'سلام، به {feature} نیاز دارم. در پلن {plan} است. می‌توانید حساب را ارتقا دهید؟',
  'This feature is available on the {plan} plan and above.': 'این امکان در پلن {plan} و بالاتر در دسترس است.',
  'Not now': 'حالا نه', 'Upgrade to {plan}': 'ارتقا به {plan}', 'Ask the owner': 'درخواست از مالک',
  'Ask your account owner for the “View billing” permission.': 'از مالک حساب مجوز «View billing» بخواهید.',
  'Could not load your plan. Refresh to try again.': 'پلن شما بارگذاری نشد. صفحه را تازه کنید.',
  'Features not in your plan': 'امکاناتی که در پلن شما نیست',
  'Your open work keeps working. Select a feature to see which plan includes it.': 'کارهای باز شما ادامه دارد. برای دیدن پلن هر امکان آن را انتخاب کنید.',
  'Every feature is included in your plan.': 'همه‌ی امکانات در پلن شما هست.',
  'Minutes forecast': 'پیش‌بینی دقیقه‌ها',
  'About {mid} by month end (range {low}–{high}). Estimated from your daily pace.': 'حدود {mid} تا پایان ماه (بازه‌ی {low} تا {high}). برآورد از روند روزانه.',
  'A forecast appears after {n} days of data.': 'پیش‌بینی پس از {n} روز داده نمایش داده می‌شود.',
  'Could not load daily calls.': 'تماس‌های روزانه بارگذاری نشد.', 'Daily call minutes this month': 'دقیقه‌ی تماس روزانه در این ماه',
  'For your expected usage, {plan} costs the least: {total} this month, before tax.': 'برای مصرف پیش‌بینی‌شده، {plan} کم‌هزینه‌ترین است: {total} در این ماه، بدون مالیات.',
  '(current)': '(فعلی)', '/mo': '/ماه', 'Forecast total {total}': 'جمع پیش‌بینی {total}', 'Too small for your usage': 'برای مصرف شما کوچک است',
  'Review plan change': 'بررسی تغییر پلن', '{n} days left in your trial': '{n} روز از دوره‌ی آزمایشی مانده', 'Ends {date}.': 'پایان: {date}.',
  'Your trial has ended.': 'دوره‌ی آزمایشی تمام شده است.', 'You do not have an active trial.': 'دوره‌ی آزمایشی فعالی ندارید.', 'See plans': 'دیدن پلن‌ها',
  'Plan limits & upgrade': 'محدودیت پلن و ارتقا', 'Your plan: {plan}': 'پلن شما: {plan}', 'Plan sections': 'بخش‌های پلن',
};

/** The English text is the key, so a missing translation falls back to readable English. */
export function translate(language: string, text: string, vars: Record<string, string | number> = {}): string {
  const base = language.startsWith('fa') ? (FA[text] ?? text) : text;
  return base.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m));
}
