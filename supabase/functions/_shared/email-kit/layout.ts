// Vireek email kit — the ONE layout every transactional email goes through.
// Pure string composition (no Deno / DOM APIs) so it runs in edge functions and Vitest.
//
// Guarantees: table layout + MSO wrapper (Outlook-safe), bulletproof button, hidden preheader,
// light + dark palettes (prefers-color-scheme and Outlook.com [data-ogsc]), lang/dir for RTL,
// plain-text twin, every dynamic value escaped, links restricted to http(s)/mailto.

import type { Severity } from "../notify/routing.ts";
import { platformEndorsementLine } from "./endorsement.ts";

// ---------- design tokens (email clients can't read CSS variables) ----------
export interface Palette {
  page: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  accent: string; // button background + eyebrow
  onAccent: string; // button label
}

const LIGHT_BASE = { page: "#faf9f5", card: "#ffffff", text: "#1c1b15", muted: "#595852", border: "#e8e6dc" };
const DARK_BASE = { page: "#141413", card: "#1c1b15", text: "#faf9f5", muted: "#b0aea5", border: "#2f2e28" };

export const LIGHT: Record<Severity, Palette> = {
  info: { ...LIGHT_BASE, accent: "#0057b3", onAccent: "#ffffff" },
  warning: { ...LIGHT_BASE, accent: "#934126", onAccent: "#ffffff" },
  high: { ...LIGHT_BASE, accent: "#934126", onAccent: "#ffffff" },
  critical: { ...LIGHT_BASE, accent: "#ac0016", onAccent: "#ffffff" },
};
export const DARK: Record<Severity, Palette> = {
  info: { ...DARK_BASE, accent: "#6eacff", onAccent: "#141413" },
  warning: { ...DARK_BASE, accent: "#ffcc00", onAccent: "#141413" },
  high: { ...DARK_BASE, accent: "#ef9477", onAccent: "#141413" },
  critical: { ...DARK_BASE, accent: "#ff7e75", onAccent: "#141413" },
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// ---------- localized chrome (footer / labels). Body copy is supplied by each template. ----------
export interface Chrome {
  eyebrow: Record<Severity, string>;
  sentBecause: string;
  preferences: string;
  help: string;
  viewInBrowserFallback: string;
}
const CHROME_EN: Chrome = {
  eyebrow: { info: "Notice", warning: "Heads up", high: "Important", critical: "Security alert" },
  sentBecause: "You are receiving this because of activity on your Vireek account.",
  preferences: "Notification preferences",
  help: "Need help? Reply to this email or visit the Help Center.",
  viewInBrowserFallback: "If a button does not work, copy this link into your browser:",
};
const CHROME_FA: Chrome = {
  eyebrow: { info: "اطلاعیه", warning: "توجه", high: "مهم", critical: "هشدار امنیتی" },
  sentBecause: "این ایمیل به‌دلیل فعالیتی در حساب ویریک شما ارسال شده است.",
  preferences: "تنظیمات اعلان‌ها",
  help: "کمک لازم دارید؟ به این ایمیل پاسخ دهید یا به مرکز راهنما سر بزنید.",
  viewInBrowserFallback: "اگر دکمه کار نکرد، این پیوند را در مرورگر خود باز کنید:",
};
const CHROME_ES: Chrome = {
  eyebrow: { info: "Aviso", warning: "Atención", high: "Importante", critical: "Alerta de seguridad" },
  sentBecause: "Recibes este correo por actividad en tu cuenta de Vireek.",
  preferences: "Preferencias de notificaciones",
  help: "¿Necesitas ayuda? Responde a este correo o visita el Centro de ayuda.",
  viewInBrowserFallback: "Si un botón no funciona, copia este enlace en tu navegador:",
};
const CHROME_FR: Chrome = {
  eyebrow: { info: "Information", warning: "Attention", high: "Important", critical: "Alerte de sécurité" },
  sentBecause: "Vous recevez cet e-mail en raison d’une activité sur votre compte Vireek.",
  preferences: "Préférences de notification",
  help: "Besoin d’aide ? Répondez à cet e-mail ou consultez le Centre d’aide.",
  viewInBrowserFallback: "Si un bouton ne fonctionne pas, copiez ce lien dans votre navigateur :",
};
const CHROME_DE: Chrome = {
  eyebrow: { info: "Hinweis", warning: "Achtung", high: "Wichtig", critical: "Sicherheitswarnung" },
  sentBecause: "Sie erhalten diese E-Mail wegen einer Aktivität in Ihrem Vireek-Konto.",
  preferences: "Benachrichtigungseinstellungen",
  help: "Brauchen Sie Hilfe? Antworten Sie auf diese E-Mail oder besuchen Sie das Hilfe-Center.",
  viewInBrowserFallback: "Wenn eine Schaltfläche nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:",
};
const CHROME_ZH: Chrome = {
  eyebrow: { info: "通知", warning: "请注意", high: "重要", critical: "安全警报" },
  sentBecause: "您收到此邮件，是因为您的 Vireek 账户有活动。",
  preferences: "通知偏好设置",
  help: "需要帮助？请回复此邮件或访问帮助中心。",
  viewInBrowserFallback: "如果按钮无法使用，请将此链接复制到浏览器中：",
};
const CHROME_HI: Chrome = {
  eyebrow: { info: "सूचना", warning: "ध्यान दें", high: "महत्वपूर्ण", critical: "सुरक्षा चेतावनी" },
  sentBecause: "आपको यह ईमेल आपके Vireek खाते में हुई गतिविधि के कारण मिला है।",
  preferences: "सूचना प्राथमिकताएँ",
  help: "मदद चाहिए? इस ईमेल का उत्तर दें या सहायता केंद्र पर जाएँ।",
  viewInBrowserFallback: "अगर कोई बटन काम न करे, तो यह लिंक अपने ब्राउज़र में कॉपी करें:",
};
const CHROME_AR: Chrome = {
  eyebrow: { info: "إشعار", warning: "تنبيه", high: "مهم", critical: "تنبيه أمني" },
  sentBecause: "تلقيت هذه الرسالة بسبب نشاط في حسابك على Vireek.",
  preferences: "إعدادات الإشعارات",
  help: "هل تحتاج إلى مساعدة؟ ردّ على هذه الرسالة أو زر مركز المساعدة.",
  viewInBrowserFallback: "إذا لم يعمل الزر، انسخ هذا الرابط إلى متصفحك:",
};
const CHROME_JA: Chrome = {
  eyebrow: { info: "お知らせ", warning: "ご注意", high: "重要", critical: "セキュリティ警告" },
  sentBecause: "このメールは、Vireek アカウントでのアクティビティに基づいて送信されています。",
  preferences: "通知設定",
  help: "お困りですか？このメールに返信するか、ヘルプセンターをご覧ください。",
  viewInBrowserFallback: "ボタンが動作しない場合は、このリンクをブラウザにコピーしてください：",
};

// All nine product languages are translated. Any other tag falls back to English (see resolveLocale).
const CHROME: Record<string, Chrome> = {

// Chrome for the other supported UI languages. Used ONLY when the caller sets `bodyIsLocalized: true`
// (i.e. the body copy really is written in that language); legacy callers keep the en/fa-only behaviour,
// so an English body is never labelled lang="es" or flipped to RTL.
const mk = (eyebrow: Chrome["eyebrow"], sentBecause: string, preferences: string, help: string, viewInBrowserFallback: string): Chrome =>
  ({ eyebrow, sentBecause, preferences, help, viewInBrowserFallback });
const CHROME_ALL: Record<string, Chrome> = {
  ...CHROME,
  es: mk({ info: "Aviso", warning: "Atención", high: "Importante", critical: "Alerta de seguridad" },
    "Recibes este correo por actividad en tu cuenta de Vireek.", "Preferencias de notificaciones",
    "¿Necesitas ayuda? Responde a este correo o visita el Centro de ayuda.", "Si un botón no funciona, copia este enlace en tu navegador:"),
  fr: mk({ info: "Avis", warning: "À noter", high: "Important", critical: "Alerte de sécurité" },
    "Vous recevez cet e-mail en raison d’une activité sur votre compte Vireek.", "Préférences de notification",
    "Besoin d’aide ? Répondez à cet e-mail ou consultez le Centre d’aide.", "Si un bouton ne fonctionne pas, copiez ce lien dans votre navigateur :"),
  de: mk({ info: "Hinweis", warning: "Achtung", high: "Wichtig", critical: "Sicherheitswarnung" },
    "Sie erhalten diese E-Mail wegen Aktivität in Ihrem Vireek-Konto.", "Benachrichtigungseinstellungen",
    "Hilfe nötig? Antworten Sie auf diese E-Mail oder besuchen Sie das Hilfezentrum.", "Funktioniert eine Schaltfläche nicht, kopieren Sie diesen Link in Ihren Browser:"),
  zh: mk({ info: "通知", warning: "请注意", high: "重要", critical: "安全警报" },
    "您收到这封邮件，是因为您的 Vireek 账户有相关活动。", "通知偏好设置",
    "需要帮助？请回复此邮件或访问帮助中心。", "如果按钮无法使用，请将此链接复制到浏览器中："),
  ja: mk({ info: "お知らせ", warning: "ご注意", high: "重要", critical: "セキュリティ警告" },
    "Vireek アカウントでの操作があったため、このメールをお送りしています。", "通知設定",
    "お困りですか？このメールに返信するか、ヘルプセンターをご覧ください。", "ボタンが動作しない場合は、このリンクをブラウザーにコピーしてください："),
  hi: mk({ info: "सूचना", warning: "ध्यान दें", high: "महत्वपूर्ण", critical: "सुरक्षा चेतावनी" },
    "आपको यह ईमेल आपके Vireek खाते की गतिविधि के कारण मिला है।", "सूचना प्राथमिकताएँ",
    "मदद चाहिए? इस ईमेल का उत्तर दें या सहायता केंद्र देखें।", "यदि बटन काम न करे, तो यह लिंक अपने ब्राउज़र में कॉपी करें:"),
  ar: mk({ info: "إشعار", warning: "تنبيه", high: "مهم", critical: "تنبيه أمني" },
    "وصلك هذا البريد بسبب نشاط في حسابك على Vireek.", "تفضيلات الإشعارات",
    "هل تحتاج إلى مساعدة؟ رد على هذا البريد أو زر مركز المساعدة.", "إذا لم يعمل الزر، انسخ هذا الرابط إلى متصفحك:"),
};
  en: CHROME_EN, es: CHROME_ES, zh: CHROME_ZH, hi: CHROME_HI, fr: CHROME_FR, de: CHROME_DE, ar: CHROME_AR, fa: CHROME_FA, ja: CHROME_JA,
};
export const RTL_LOCALES = new Set(["ar", "fa", "he", "ur"]);

/** "fa-IR" -> "fa" -> "en". Never throws, never returns an unsupported tag. */
export function resolveLocale(locale: string | null | undefined, supported: Iterable<string> = Object.keys(CHROME)): string {
  const set = new Set(supported);
  const tag = (locale ?? "").trim().toLowerCase().replace("_", "-");
  if (set.has(tag)) return tag;
  const base = tag.split("-")[0];
  return set.has(base) ? base : "en";
}

// ---------- escaping & link safety ----------
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
/** Only http(s) and mailto survive; anything else (javascript:, data:, …) becomes "#". */
export function safeUrl(url: string): string {
  const u = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : "#";
}
/** Paragraphs separated by blank lines; single newlines become <br>. */
function paragraphs(s: string, cls: string, style: string): string {
  return s
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p class="${cls}" style="margin:0 0 16px;${style}">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// ---------- contrast (used by tests to prove WCAG AA for every palette) ----------
export function contrastRatio(fg: string, bg: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// ---------- public API ----------
export interface EmailAction {
  label: string;
  url: string;
}
export interface RenderEmailInput {
  locale?: string | null;
  subject: string;
  /** Inbox preview line (≈40–90 chars). Never repeat the title verbatim. */
  preheader: string;
  title: string;
  /** Body copy; blank line = new paragraph. */
  body: string;
  severity?: Severity;
  /** Key/value facts, e.g. What / When / Where / Device. */
  facts?: Array<[string, string]>;
  action?: EmailAction;
  /** Shown under the button, e.g. "If this wasn't you, …". Optional second CTA. */
  notYou?: { text: string; action: EmailAction };
  siteUrl: string;
  /** Link to notification preferences — shown only when provided (legally required for non-transactional mail). */
  preferencesUrl?: string;
  brandName?: string;
  /** Tenant/white-label footer lines appended after the Vireek footer (already plain text). */
  extraFooterLines?: string[];
  endorsementLine?: string | null;
}
export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  lang: string;
  dir: "ltr" | "rtl";
}

function button(a: EmailAction, p: Palette, cls = "btn"): string {
  const href = esc(safeUrl(a.url));
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>` +
    `<td class="${cls}" bgcolor="${p.accent}" style="background:${p.accent};border-radius:8px;mso-padding-alt:12px 22px">` +
    `<a class="${cls}-a" href="${href}" style="display:inline-block;padding:12px 22px;font:600 15px/1.2 ${FONT};color:${p.onAccent};text-decoration:none;border-radius:8px">${esc(a.label)}</a>` +
    `</td></tr></table>`
  );
}

export function renderEmail(i: RenderEmailInput): RenderedEmail {
  const severity: Severity = i.severity ?? "info";
  const chromeMap = i.bodyIsLocalized ? CHROME_ALL : CHROME;
  const lang = resolveLocale(i.locale, Object.keys(chromeMap));
  const dir: "ltr" | "rtl" = RTL_LOCALES.has(lang) ? "rtl" : "ltr";
  const chrome = chromeMap[lang] ?? CHROME_EN;
  const L = LIGHT[severity];
  const D = DARK[severity];
  const brand = i.brandName ?? "Vireek";
  const align = dir === "rtl" ? "right" : "left";

  const factsHtml = (i.facts ?? []).length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px;border-top:1px solid ${L.border}" class="rule">` +
      (i.facts ?? [])
        .map(
          ([k, v]) =>
            `<tr><td class="muted rule" style="padding:10px 16px 10px 0;border-bottom:1px solid ${L.border};font:14px/1.4 ${FONT};color:${L.muted};text-align:${align}" width="34%" valign="top">${esc(k)}</td>` +
            `<td class="txt rule" style="padding:10px 0;border-bottom:1px solid ${L.border};font:600 14px/1.4 ${FONT};color:${L.text};text-align:${align}" valign="top">${esc(v)}</td></tr>`,
        )
        .join("") +
      `</table>`
    : "";

  const notYouHtml = i.notYou
    ? `<p class="txt" style="margin:0 0 12px;font:15px/1.5 ${FONT};color:${L.text}">${esc(i.notYou.text)}</p>${button(i.notYou.action, { ...L, accent: L.text, onAccent: L.card }, "btn2")}`
    : "";

  const linkFallback = i.action
    ? `<p class="muted" style="margin:0 0 16px;font:12px/1.5 ${FONT};color:${L.muted};word-break:break-all">${esc(chrome.viewInBrowserFallback)}<br>${esc(safeUrl(i.action.url))}</p>`
    : "";

  const platformBranded = !i.brandName || i.brandName === "Vireek";
  const endorsement = platformBranded ? (i.endorsementLine === undefined ? platformEndorsementLine() : i.endorsementLine) : null;
  const footerLines = [chrome.sentBecause, ...(i.extraFooterLines ?? [])];
  const footerHtml =
    footerLines.map((l) => `<p class="muted" style="margin:0 0 6px;font:12px/1.5 ${FONT};color:${L.muted}">${esc(l)}</p>`).join("") +
    `<p class="muted" style="margin:0;font:12px/1.5 ${FONT};color:${L.muted}">${esc(chrome.help)}` +
    (i.preferencesUrl ? ` · <a class="lnk" href="${esc(safeUrl(i.preferencesUrl))}" style="color:${L.muted};text-decoration:underline">${esc(chrome.preferences)}</a>` : "") +
    `</p>` + (endorsement ? `<p class="muted" style="margin:6px 0 0;font:12px/1.5 ${FONT};color:${L.muted}">${esc(endorsement)}</p>` : "");

  const dark = (P: Palette) =>
    `.pg{background:${P.page}!important}.card{background:${P.card}!important}.txt{color:${P.text}!important}.muted,.lnk{color:${P.muted}!important}` +
    `.rule{border-color:${P.border}!important}.eyebrow{color:${P.accent}!important}` +
    `.btn{background:${P.accent}!important}.btn-a{color:${P.onAccent}!important}.btn2{background:${P.text}!important}.btn2-a{color:${P.card}!important}`;

  const html =
    `<!doctype html><html lang="${lang}" dir="${dir}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>` +
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">` +
    `<meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting">` +
    `<title>${esc(i.subject)}</title>` +
    `<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->` +
    `<style>:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0;padding:0;-webkit-text-size-adjust:100%}` +
    `@media (max-width:600px){.wrap{width:100%!important}.pad{padding:24px 20px!important}}` +
    `@media (prefers-color-scheme:dark){${dark(D)}}[data-ogsc] .pg{background:${D.page}!important}[data-ogsc] .card{background:${D.card}!important}[data-ogsc] .txt{color:${D.text}!important}[data-ogsc] .muted{color:${D.muted}!important}` +
    `</style></head>` +
    `<body class="pg" style="margin:0;padding:0;background:${L.page}">` +
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${L.page};opacity:0">${esc(i.preheader)}${"&nbsp;&zwnj;".repeat(40)}</div>` +
    `<table role="presentation" class="pg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${L.page}" style="background:${L.page}"><tr><td align="center" style="padding:24px 12px">` +
    `<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->` +
    `<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">` +
    `<tr><td style="padding:0 4px 16px;text-align:${align};font:700 20px/1 ${FONT};letter-spacing:-.02em"><a href="${esc(safeUrl(i.siteUrl))}" class="txt" style="color:${L.text};text-decoration:none">${esc(brand)}</a></td></tr>` +
    `<tr><td class="card pad" bgcolor="${L.card}" style="background:${L.card};border:1px solid ${L.border};border-radius:12px;padding:32px;text-align:${align}">` +
    `<p class="eyebrow" style="margin:0 0 8px;font:700 12px/1 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${L.accent}">${esc(chrome.eyebrow[severity])}</p>` +
    `<h1 class="txt" style="margin:0 0 16px;font:700 22px/1.3 ${FONT};color:${L.text}">${esc(i.title)}</h1>` +
    paragraphs(i.body, "txt", `font:15px/1.6 ${FONT};color:${L.text}`) +
    factsHtml +
    (i.action ? button(i.action, L) : "") +
    linkFallback +
    notYouHtml +
    `</td></tr>` +
    `<tr><td style="padding:16px 4px 0;text-align:${align}">${footerHtml}</td></tr>` +
    `</table><!--[if mso]></td></tr></table><![endif]-->` +
    `</td></tr></table></body></html>`;

  const text =
    `${i.title}\n\n${i.body.trim()}\n` +
    ((i.facts ?? []).length ? `\n${(i.facts ?? []).map(([k, v]) => `${k}: ${v}`).join("\n")}\n` : "") +
    (i.action ? `\n${i.action.label}: ${safeUrl(i.action.url)}\n` : "") +
    (i.notYou ? `\n${i.notYou.text}\n${i.notYou.action.label}: ${safeUrl(i.notYou.action.url)}\n` : "") +
    `\n--\n${footerLines.join("\n")}\n${chrome.help}` +
    (i.preferencesUrl ? `\n${chrome.preferences}: ${safeUrl(i.preferencesUrl)}` : "") +
    (endorsement ? `\n${endorsement}` : "") +
    `\n`;

  return { subject: i.subject, html, text, lang, dir };
}
