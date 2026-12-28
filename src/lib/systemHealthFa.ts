/** Persian display text for system-health checks. Unknown text is shown unchanged. */
import type { HealthCheck } from '@/lib/systemHealth';

const EXACT: Record<string, string> = {
  'Voice AI': 'دستیار صوتی', 'Phone numbers': 'شماره‌های تلفن', 'SMS / A2P': 'پیامک / A2P', 'Webhooks': 'وب‌هوک‌ها',
  'No voice assistant is linked — calls cannot be answered': 'دستیار صوتی متصل نیست؛ تماس‌ها پاسخ داده نمی‌شوند',
  'Assistant linked': 'دستیار متصل است',
  'No phone number — add or port one': 'شماره‌ای ندارید؛ اضافه یا منتقل کنید',
  'Active numbers have voice disabled': 'تماس صوتی روی شماره‌های فعال خاموش است',
  'A2P approved but no number has SMS enabled': 'A2P تأیید شده ولی پیامک روی هیچ شماره‌ای فعال نیست',
  'A2P registration pending carrier review': 'ثبت A2P در انتظار بررسی اپراتور است',
  'SMS numbers are blocked by carriers until A2P is registered': 'اپراتورها تا ثبت A2P پیامک‌ها را مسدود می‌کنند',
  'SMS not set up': 'پیامک راه‌اندازی نشده',
  'Subscription suspended for non-payment': 'اشتراک به‌دلیل عدم پرداخت معلق شده',
  'No payment method on file': 'روش پرداختی ثبت نشده',
  'Stripe payments onboarding incomplete': 'راه‌اندازی پرداخت Stripe کامل نشده',
  'Billing active · payments enabled': 'صورت‌حساب و دریافت پرداخت فعال است',
  'Billing active': 'صورت‌حساب فعال است', 'Not connected': 'متصل نیست', 'Connected': 'متصل',
  'Webhook integration is failing': 'اتصال وب‌هوک خطا دارد', 'No webhooks configured': 'وب‌هوکی تنظیم نشده',
  'Link assistant': 'اتصال دستیار', 'Review assistant': 'بررسی دستیار', 'Manage numbers': 'مدیریت شماره‌ها',
  'Fix A2P registration': 'اصلاح ثبت A2P', 'Enable SMS': 'فعال‌سازی پیامک', 'Set up SMS': 'راه‌اندازی پیامک',
  'Update payment': 'به‌روزرسانی پرداخت', 'Add payment method': 'افزودن روش پرداخت', 'Finish Stripe setup': 'تکمیل Stripe',
  'Fix webhooks': 'اصلاح وب‌هوک', 'Add webhook': 'افزودن وب‌هوک',
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^No calls in 7 days/, () => '۷ روز است تماسی نبوده؛ یک تماس آزمایشی بگیرید'],
  [/^Linked · last call/, () => 'متصل است و تماس دریافت کرده'],
  [/^No active number yet \((.+)\)$/, (m) => `هنوز شماره‌ی فعالی ندارید (${m[1]})`],
  [/^(\d+) active voice numbers?$/, (m) => `${m[1]} شماره‌ی صوتی فعال`],
  [/^A2P registration rejected(?:: (.+))?$/, (m) => `ثبت A2P رد شده${m[1] ? `: ${m[1]}` : ''}`],
  [/^A2P approved · (\d+) SMS numbers?$/, (m) => `A2P تأیید شده · ${m[1]} شماره‌ی پیامکی`],
  [/^Payment past due(?:: (.+))?$/, (m) => `پرداخت عقب افتاده${m[1] ? `: ${m[1]}` : ''}`],
  [/^(\d+) of (\d+) endpoints? failing$/, (m) => `${m[1]} از ${m[2]} مقصد خطا دارد`],
  [/^(\d+) of (\d+) deliveries failed in 24h/, (m) => `${m[1]} از ${m[2]} ارسال در ۲۴ ساعت ناموفق بود`],
  [/^(\d+) deliveries in 24h, none failed$/, (m) => `${m[1]} ارسال در ۲۴ ساعت، بدون خطا`],
  [/^Connect (.+)$/, (m) => `اتصال ${m[1]}`],
  [/^Open (.+)$/, (m) => `باز کردن ${m[1]}`],
];

export function toFa(text: string): string {
  if (EXACT[text]) return EXACT[text];
  for (const [re, fmt] of PATTERNS) {
    const m = text.match(re);
    if (m) return fmt(m);
  }
  return text;
}

export function localizeCheck(c: HealthCheck, fa: boolean): HealthCheck {
  return fa ? { ...c, label: toFa(c.label), summary: toFa(c.summary), fix: c.fix && { ...c.fix, label: toFa(c.fix.label) } } : c;
}
