// supabase/functions/_shared/shadow/digest.ts
//
// Shadow Mode progress emails (day 1 / 3 / 7): pure planning + localized copy. No I/O, no Deno APIs.
// The edge function (shadow-digest) owns claiming, sending and logging.
//
// Rules pinned by digest.test.ts:
//   * Day 1 and 3 go out once the trial reaches that day. If several are overdue only the LATEST is sent;
//     the older ones are marked superseded (never sent late, never out of order).
//   * Day 7 is sent only when the final report exists (trial completed) so the email never shows a
//     partial estimate and always links to a finished report.
//   * Money is only ever shown together with the localized "estimate - not realized revenue" label.
//   * All dynamic values are escaped by the email kit; copy exists for the 9 supported languages.

import { renderEmail, type RenderedEmail } from "../email-kit/layout.ts";
import { toAbsoluteUrl } from "../email-kit/notification.ts";
import { LANGUAGE_META, DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, type LanguageCode } from "../i18n/languages.ts";
import { DIGEST_DAYS, trialDay } from "./logic.ts";

export type DigestDay = 1 | 3 | 7;
export const DIGEST_MAX_ATTEMPTS = 6;
/** Retry back-off after a failed send: 30 min, doubling, capped at 12 h. */
export function digestBackoffMinutes(attempts: number): number {
  const a = Number.isFinite(attempts) ? Math.max(0, Math.floor(attempts)) : 0;
  return Math.min(12 * 60, 30 * 2 ** a);
}

export interface DigestPlan { send: DigestDay; supersede: DigestDay[] }

export function planDigest(
  startedAtIso: string, nowIso: string, sentDays: readonly number[],
  status: string, reportReady: boolean,
): DigestPlan | null {
  if (status !== "active" && status !== "completed") return null;
  const day = trialDay(startedAtIso, nowIso);
  if (day < 1) return null;
  const due: DigestDay[] = [];
  for (const d of DIGEST_DAYS) {
    if (sentDays.includes(d)) continue;
    if (d === 7 ? (status === "completed" && reportReady) : day >= d) due.push(d as DigestDay);
  }
  if (!due.length) return null;
  const send = due[due.length - 1];
  return { send, supersede: due.filter((d) => d < send) };
}

export function resolveDigestLanguage(raw: string | null | undefined): LanguageCode {
  const base = String(raw ?? "").trim().toLowerCase().replace("_", "-").split("-")[0];
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(base) ? (base as LanguageCode) : DEFAULT_LANGUAGE;
}

interface Copy {
  subject: [string, string, string]; body: [string, string, string];
  facts: [string, string, string, string, string]; // seen, unanswered, after hours, emergencies, capturable
  estimate: string; estimateNote: string; cta: [string, string]; noCalls: string;
}

const COPY: Record<LanguageCode, Copy> = {
  en: {
    subject: ["{name} · Day 1 of your Shadow Mode trial", "{name} · Day 3 of your Shadow Mode trial", "{name} · Your Shadow Mode report is ready"],
    body: [
      "{name} has been listening to your calls for a day. She has not spoken to, texted or booked anyone: everything below is what she would have done.",
      "Three days in. Open a few Shadow Cards and mark what {name} got right or wrong. Your corrections shape the final report. Nothing changes in how your live calls are handled.",
      "The 7-day trial is complete and your Proof-of-Value report is ready. {name} did not speak to a single caller during these seven days.",
    ],
    facts: ["Calls seen", "Missed or voicemail", "After hours", "Emergencies flagged", "Calls she would have captured"],
    estimate: "Estimated revenue range", estimateNote: "Estimate — not realized revenue",
    cta: ["Review Shadow Cards", "Open the report"],
    noCalls: "No calls have been observed yet. Check on the Shadow Mode page that call forwarding is set up.",
  },
  es: {
    subject: ["{name} · Día 1 de tu prueba de Modo Sombra", "{name} · Día 3 de tu prueba de Modo Sombra", "{name} · Tu informe de Modo Sombra está listo"],
    body: [
      "{name} lleva un día escuchando tus llamadas. No ha hablado, escrito ni reservado con nadie: lo que ves abajo es lo que habría hecho.",
      "Van tres días. Abre algunas tarjetas Sombra y marca lo que {name} hizo bien o mal. Tus correcciones dan forma al informe final. Nada cambia en cómo se atienden tus llamadas reales.",
      "La prueba de 7 días ha terminado y tu informe de valor está listo. {name} no habló con ningún cliente durante estos siete días.",
    ],
    facts: ["Llamadas vistas", "Perdidas o buzón de voz", "Fuera de horario", "Emergencias detectadas", "Llamadas que habría captado"],
    estimate: "Rango estimado de ingresos", estimateNote: "Estimación — no son ingresos realizados",
    cta: ["Revisar tarjetas Sombra", "Abrir el informe"],
    noCalls: "Todavía no se ha observado ninguna llamada. Comprueba en la página de Modo Sombra que el desvío de llamadas esté configurado.",
  },
  fr: {
    subject: ["{name} · Jour 1 de votre essai du Mode Ombre", "{name} · Jour 3 de votre essai du Mode Ombre", "{name} · Votre rapport du Mode Ombre est prêt"],
    body: [
      "{name} écoute vos appels depuis un jour. Elle n’a parlé à personne, n’a envoyé aucun SMS et n’a rien réservé : ce qui suit correspond à ce qu’elle aurait fait.",
      "Trois jours déjà. Ouvrez quelques fiches Ombre et indiquez ce que {name} a bien ou mal fait. Vos corrections alimentent le rapport final. Rien ne change dans le traitement de vos appels réels.",
      "L’essai de 7 jours est terminé et votre rapport de valeur est prêt. {name} n’a parlé à aucun appelant pendant ces sept jours.",
    ],
    facts: ["Appels observés", "Manqués ou messagerie", "Hors horaires", "Urgences signalées", "Appels qu’elle aurait pris"],
    estimate: "Fourchette de revenus estimée", estimateNote: "Estimation — pas un revenu réalisé",
    cta: ["Examiner les fiches Ombre", "Ouvrir le rapport"],
    noCalls: "Aucun appel n’a encore été observé. Vérifiez sur la page Mode Ombre que le renvoi d’appels est configuré.",
  },
  de: {
    subject: ["{name} · Tag 1 Ihrer Schattenmodus-Testphase", "{name} · Tag 3 Ihrer Schattenmodus-Testphase", "{name} · Ihr Schattenmodus-Bericht ist fertig"],
    body: [
      "{name} hört seit einem Tag Ihre Anrufe mit. Sie hat mit niemandem gesprochen, keine SMS geschickt und nichts gebucht: Alles unten ist das, was sie getan hätte.",
      "Drei Tage sind vorbei. Öffnen Sie einige Schatten-Karten und markieren Sie, was {name} richtig oder falsch gemacht hat. Ihre Korrekturen fließen in den Abschlussbericht ein. An der Bearbeitung Ihrer echten Anrufe ändert sich nichts.",
      "Die 7-tägige Testphase ist abgeschlossen und Ihr Wertnachweis-Bericht liegt vor. {name} hat in diesen sieben Tagen mit keinem Anrufer gesprochen.",
    ],
    facts: ["Beobachtete Anrufe", "Verpasst oder Mailbox", "Außerhalb der Geschäftszeiten", "Gemeldete Notfälle", "Anrufe, die sie angenommen hätte"],
    estimate: "Geschätzte Umsatzspanne", estimateNote: "Schätzung — kein realisierter Umsatz",
    cta: ["Schatten-Karten prüfen", "Bericht öffnen"],
    noCalls: "Bisher wurde kein Anruf beobachtet. Prüfen Sie auf der Seite Schattenmodus, ob die Rufweiterleitung eingerichtet ist.",
  },
  zh: {
    subject: ["{name} · 影子模式试用第 1 天", "{name} · 影子模式试用第 3 天", "{name} · 您的影子模式报告已生成"],
    body: [
      "{name} 已旁听您的来电一天。她没有与任何人通话、发短信或预约，下面的内容都是她“本会采取”的做法。",
      "已经三天了。请打开几张影子卡片，标记 {name} 判断对或错的地方。您的修正会进入最终报告。您实际来电的处理方式不会有任何变化。",
      "7 天试用已结束，价值证明报告已生成。这七天里，{name} 没有与任何来电者交谈。",
    ],
    facts: ["已观察来电", "未接或语音留言", "非营业时间", "标记的紧急情况", "她本可接住的来电"],
    estimate: "预估收入区间", estimateNote: "预估值——并非已实现收入",
    cta: ["查看影子卡片", "打开报告"],
    noCalls: "尚未观察到任何来电。请在影子模式页面确认已设置呼叫转移。",
  },
  ja: {
    subject: ["{name} · シャドウモード試用 1 日目", "{name} · シャドウモード試用 3 日目", "{name} · シャドウモードのレポートが完成しました"],
    body: [
      "{name} は 1 日間、通話を聞いていました。誰とも話さず、SMS も予約も行っていません。以下は、彼女がしたはずの対応です。",
      "3 日が経ちました。シャドウカードをいくつか開き、{name} の判断が正しかったか誤りだったかを記録してください。修正は最終レポートに反映されます。実際の通話対応は何も変わりません。",
      "7 日間の試用が終わり、効果検証レポートが完成しました。この 7 日間、{name} は発信者と一度も話していません。",
    ],
    facts: ["確認した通話数", "不在または留守番電話", "営業時間外", "緊急と判定した件数", "対応できたはずの通話"],
    estimate: "推定売上レンジ", estimateNote: "推定値 — 実現した売上ではありません",
    cta: ["シャドウカードを確認", "レポートを開く"],
    noCalls: "まだ通話を確認できていません。シャドウモードのページで着信転送が設定されているか確認してください。",
  },
  hi: {
    subject: ["{name} · शैडो मोड ट्रायल का दिन 1", "{name} · शैडो मोड ट्रायल का दिन 3", "{name} · आपकी शैडो मोड रिपोर्ट तैयार है"],
    body: [
      "{name} एक दिन से आपकी कॉल सुन रही है। उसने किसी से बात नहीं की, कोई SMS नहीं भेजा और कोई बुकिंग नहीं की। नीचे जो है, वह वही है जो वह करती।",
      "तीन दिन पूरे हुए। कुछ शैडो कार्ड खोलें और बताएँ कि {name} ने क्या सही किया और क्या गलत। आपके सुधार अंतिम रिपोर्ट में शामिल होंगे। आपकी असली कॉल जिस तरह संभाली जाती हैं, उसमें कोई बदलाव नहीं होता।",
      "7 दिन का ट्रायल पूरा हो गया है और आपकी प्रूफ़-ऑफ़-वैल्यू रिपोर्ट तैयार है। इन सात दिनों में {name} ने किसी कॉलर से बात नहीं की।",
    ],
    facts: ["देखी गई कॉल", "छूटी हुई या वॉइसमेल", "कार्य-समय के बाद", "आपातकालीन कॉल", "जो कॉल वह संभाल लेती"],
    estimate: "अनुमानित राजस्व सीमा", estimateNote: "अनुमान — वास्तविक राजस्व नहीं",
    cta: ["शैडो कार्ड देखें", "रिपोर्ट खोलें"],
    noCalls: "अभी तक कोई कॉल नहीं देखी गई है। शैडो मोड पेज पर जाँचें कि कॉल फ़ॉरवर्डिंग सेट है।",
  },
  ar: {
    subject: ["{name} · اليوم 1 من تجربة وضع الظل", "{name} · اليوم 3 من تجربة وضع الظل", "{name} · تقرير وضع الظل جاهز"],
    body: [
      "تستمع {name} إلى مكالماتك منذ يوم. لم تتحدث مع أحد ولم ترسل رسائل ولم تحجز أي موعد؛ كل ما يلي هو ما كانت ستفعله.",
      "مضت ثلاثة أيام. افتح بعض بطاقات الظل وحدّد ما أصابت فيه {name} وما أخطأت فيه. تصحيحاتك تدخل في التقرير النهائي. لا يتغير شيء في طريقة معالجة مكالماتك الفعلية.",
      "انتهت التجربة لمدة 7 أيام وأصبح تقرير إثبات القيمة جاهزًا. لم تتحدث {name} مع أي متصل خلال هذه الأيام السبعة.",
    ],
    facts: ["المكالمات المرصودة", "فائتة أو بريد صوتي", "خارج ساعات العمل", "حالات طارئة", "مكالمات كانت ستلتقطها"],
    estimate: "نطاق الإيرادات التقديري", estimateNote: "تقدير — وليس إيرادًا محققًا",
    cta: ["مراجعة بطاقات الظل", "فتح التقرير"],
    noCalls: "لم تُرصد أي مكالمة بعد. تحقق في صفحة وضع الظل من إعداد تحويل المكالمات.",
  },
  fa: {
    subject: ["{name} · روز ۱ آزمایش حالت سایه", "{name} · روز ۳ آزمایش حالت سایه", "{name} · گزارش حالت سایه آماده است"],
    body: [
      "{name} یک روز است که به تماس‌های شما گوش می‌دهد. با هیچ‌کس صحبت نکرده، پیامکی نفرستاده و وقتی رزرو نکرده است؛ هر چه در ادامه می‌بینید کاری است که او انجام می‌داد.",
      "سه روز گذشته است. چند کارت سایه را باز کنید و مشخص کنید {name} کجا درست و کجا غلط عمل کرده است. اصلاح‌های شما در گزارش نهایی اثر می‌گذارد. شیوه‌ی رسیدگی به تماس‌های واقعی شما هیچ تغییری نمی‌کند.",
      "آزمایش ۷ روزه تمام شد و گزارش اثبات ارزش آماده است. {name} در این هفت روز با هیچ تماس‌گیرنده‌ای صحبت نکرد.",
    ],
    facts: ["تماس‌های مشاهده‌شده", "بی‌پاسخ یا پیام صوتی", "خارج از ساعت کاری", "موارد اضطراری", "تماس‌هایی که او پاسخ می‌داد"],
    estimate: "بازه‌ی برآورد درآمد", estimateNote: "برآورد — درآمد محقق‌شده نیست",
    cta: ["بررسی کارت‌های سایه", "باز کردن گزارش"],
    noCalls: "هنوز هیچ تماسی مشاهده نشده است. در صفحه‌ی حالت سایه بررسی کنید که انتقال تماس تنظیم شده باشد.",
  },
};

export interface DigestCounts { callsSeen: number; unanswered: number; afterHours: number; emergencies: number; capturable: number }
export interface DigestInput {
  day: DigestDay; locale: string | null | undefined; assistantName: string; counts: DigestCounts;
  /** Only honoured on day 7. */
  estimate: { lowCents: number; highCents: number } | null;
  siteUrl: string; currency?: string;
}

const fill = (s: string, name: string) => s.split("{name}").join(name);
const safeName = (n: string) => (n.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || "Sarah");
const int = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

function fmtMoney(cents: number, lang: LanguageCode, currency: string): string {
  try { return new Intl.NumberFormat(LANGUAGE_META[lang].locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100); }
  catch { return `${currency} ${Math.round(cents / 100)}`; }
}

export function buildDigestEmail(i: DigestInput): RenderedEmail {
  const lang = resolveDigestLanguage(i.locale);
  const c = COPY[lang];
  const name = safeName(i.assistantName);
  const idx = i.day === 1 ? 0 : i.day === 3 ? 1 : 2;
  const k = i.counts;
  const facts: Array<[string, string]> = [
    [c.facts[0], String(int(k.callsSeen))], [c.facts[1], String(int(k.unanswered))], [c.facts[2], String(int(k.afterHours))],
    [c.facts[3], String(int(k.emergencies))], [c.facts[4], String(int(k.capturable))],
  ];
  const cur = i.currency ?? "USD";
  if (i.day === 7 && i.estimate && Number.isFinite(i.estimate.lowCents) && Number.isFinite(i.estimate.highCents)) {
    facts.push([c.estimate, `${fmtMoney(i.estimate.lowCents, lang, cur)} – ${fmtMoney(i.estimate.highCents, lang, cur)} (${c.estimateNote})`]);
  }
  let body = fill(c.body[idx], name);
  if (int(k.callsSeen) === 0 && i.day !== 7) body += `\n\n${c.noCalls}`;
  const subject = fill(c.subject[idx], name);
  return renderEmail({
    locale: lang, bodyIsLocalized: true, subject, preheader: body.split("\n")[0].slice(0, 90), title: subject, body, severity: "info", facts,
    action: { label: i.day === 7 ? c.cta[1] : c.cta[0], url: toAbsoluteUrl("/dashboard/shadow-mode", i.siteUrl) },
    siteUrl: i.siteUrl,
  });
}
