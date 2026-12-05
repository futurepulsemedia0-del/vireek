// Pure helpers for the weekly cash digest (no imports, runs in Deno and Vitest).

export interface DigestAction { invoice_number: string | null; customer_name: string; balance_cents: number; age_days: number; action: string; reason_code: string }
export interface DigestPayload {
  as_of: string; timezone: string; open_count: number; open_balance_cents: number; cash_at_risk_cents: number;
  dso_days: number | null; open_without_due_date: number; actions: DigestAction[];
}
export type DigestLang = 'en' | 'fa';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** One digest per tenant, recipient and ISO week (Monday-based, tenant time zone). */
export function weeklyDigestKey(tenantId: string, recipient: string, asOf: string, tz: string): string {
  const [y, m, day] = localDate(asOf, tz).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day));
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3);
  const isoYear = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(isoYear, 0, 1)) / 86_400_000 + 1) / 7);
  return `${tenantId}:${recipient.toLowerCase()}:${isoYear}-W${String(week).padStart(2, '0')}`;
}

const STR = {
  en: {
    subject: (stuck: string) => `Your weekly cash report: ${stuck} unpaid for more than 30 days`,
    greeting: 'Here is where your money stands this week.',
    open: 'Unpaid invoices', atRisk: 'Unpaid for more than 30 days', dso: 'Average days to get paid (DSO)',
    dsoNone: 'Not enough recent invoices to calculate', days: 'days', actionsTitle: 'Three things to do next',
    noActions: 'No invoice needs action right now.',
    dq: (n: number) => `${n} unpaid invoice(s) have no due date, so some numbers may look better than they are.`,
    footer: 'This report is read-only. Nothing was sent to your customers and no invoice was changed.',
    unsub: 'Stop receiving this report', age: (d: number) => `${d} days old`,
    act: {
      fix_rejection: (n: string, c: string) => `Fix the rejection on invoice ${n} (${c}) and send it again.`,
      resubmit: (n: string, c: string) => `Resubmit invoice ${n} (${c}); the problem was fixed.`,
      request_approval: (n: string, c: string) => `Ask ${c} to confirm they received and approved invoice ${n}.`,
      call_ap_contact: (n: string, c: string) => `Call the accounts-payable contact at ${c} about invoice ${n}.`,
      escalate: (n: string, c: string) => `Escalate invoice ${n} (${c}) to someone with authority at the customer.`,
      draft_demand_letter_for_review: (n: string, c: string) => `Review a draft demand letter for invoice ${n} (${c}). Nothing is sent until you approve it.`,
    } as Record<string, (n: string, c: string) => string>,
  },
  fa: {
    subject: (stuck: string) => `گزارش هفتگی نقدینگی: ${stuck} بیش از ۳۰ روز پرداخت‌نشده`,
    greeting: 'وضعیت پول شما در این هفته این است.',
    open: 'فاکتورهای پرداخت‌نشده', atRisk: 'پرداخت‌نشده بیش از ۳۰ روز', dso: 'میانگین روز تا دریافت پول (DSO)',
    dsoNone: 'فاکتور اخیر کافی برای محاسبه نیست', days: 'روز', actionsTitle: 'سه کار بعدی',
    noActions: 'در حال حاضر هیچ فاکتوری نیاز به اقدام ندارد.',
    dq: (n: number) => `${n} فاکتور پرداخت‌نشده تاریخ سررسید ندارد؛ پس ممکن است برخی اعداد بهتر از واقعیت دیده شوند.`,
    footer: 'این گزارش فقط‌خواندنی است. چیزی برای مشتریان شما ارسال نشده و هیچ فاکتوری تغییر نکرده است.',
    unsub: 'دریافت نکردن این گزارش', age: (d: number) => `${d} روز از صدور`,
    act: {
      fix_rejection: (n: string, c: string) => `ایراد رد شدن فاکتور ${n} (${c}) را برطرف و دوباره ارسال کنید.`,
      resubmit: (n: string, c: string) => `فاکتور ${n} (${c}) را دوباره ارسال کنید؛ مشکل برطرف شده است.`,
      request_approval: (n: string, c: string) => `از ${c} بخواهید دریافت و تأیید فاکتور ${n} را اعلام کند.`,
      call_ap_contact: (n: string, c: string) => `با مسئول حساب‌های پرداختنی ${c} درباره‌ی فاکتور ${n} تماس بگیرید.`,
      escalate: (n: string, c: string) => `فاکتور ${n} (${c}) را به فرد دارای اختیار در سمت مشتری ارجاع دهید.`,
      draft_demand_letter_for_review: (n: string, c: string) => `پیش‌نویس نامه‌ی مطالبه‌ی فاکتور ${n} (${c}) را بازبینی کنید. تا تأیید شما چیزی ارسال نمی‌شود.`,
    } as Record<string, (n: string, c: string) => string>,
  },
} as const;

function money(cents: number, lang: DigestLang): string {
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}
function num(n: number, lang: DigestLang, digits = 0): string {
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function renderDigest(p: DigestPayload, lang: DigestLang, unsubscribeUrl: string): { subject: string; html: string; text: string } {
  const s = STR[lang];
  const safeUrl = /^https:\/\//.test(unsubscribeUrl) ? unsubscribeUrl : '';
  const dsoText = p.dso_days === null ? s.dsoNone : `${num(p.dso_days, lang, 1)} ${s.days}`;
  const rows: [string, string][] = [
    [s.open, `${num(p.open_count, lang)} — ${money(p.open_balance_cents, lang)}`],
    [s.atRisk, money(p.cash_at_risk_cents, lang)],
    [s.dso, dsoText],
  ];
  const actions = p.actions.slice(0, 3).map((a) => {
    const f = s.act[a.action];
    const n = a.invoice_number ?? '—';
    return `${f ? f(n, a.customer_name) : n} (${money(a.balance_cents, lang)}, ${s.age(a.age_days)})`;
  });
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const html = `<div dir="${dir}" lang="${lang}" style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111">
<p>${escapeHtml(s.greeting)}</p>
<table role="presentation" width="100%" cellpadding="8" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="border-bottom:1px solid #ddd">${escapeHtml(k)}</td><td style="border-bottom:1px solid #ddd"><strong>${escapeHtml(v)}</strong></td></tr>`).join('')}</table>
<h2 style="font-size:16px">${escapeHtml(s.actionsTitle)}</h2>
${actions.length ? `<ol>${actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ol>` : `<p>${escapeHtml(s.noActions)}</p>`}
${p.open_without_due_date > 0 ? `<p style="color:#555">${escapeHtml(s.dq(p.open_without_due_date))}</p>` : ''}
<p style="color:#555;font-size:12px">${escapeHtml(s.footer)}${safeUrl ? ` <a href="${escapeHtml(safeUrl)}">${escapeHtml(s.unsub)}</a>` : ''}</p></div>`;
  const text = [s.greeting, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', s.actionsTitle, ...(actions.length ? actions.map((a, i) => `${i + 1}. ${a}`) : [s.noActions]),
    ...(p.open_without_due_date > 0 ? ['', s.dq(p.open_without_due_date)] : []), '', s.footer, ...(safeUrl ? [`${s.unsub}: ${safeUrl}`] : [])].join('\n');
  return { subject: s.subject(money(p.cash_at_risk_cents, lang)), html, text };
}
