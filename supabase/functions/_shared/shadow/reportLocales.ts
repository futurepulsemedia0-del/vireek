// supabase/functions/_shared/shadow/reportLocales.ts
//
// Locale layer for the Shadow Mode "Proof of Value" report (HTML + PDF). Pure, no I/O.
//   * 9 UI languages for the HTML report (RTL for ar / fa).
//   * The PDF is drawn with jsPDF's built-in Latin fonts, so only en / es / fr / de are drawable there;
//     every other locale falls back to English for the PDF (never to boxes / mojibake).
//   * The stored payload keeps its English sentences (notes, formula). They are translated at RENDER time
//     by recognising their fixed shape; unknown text is shown unchanged (never dropped, never guessed).
//   * The "estimate — not realized revenue" label is part of the locale strings and is ALWAYS rendered
//     next to any money figure.

export const REPORT_LOCALES = ["en", "es", "fr", "de", "zh", "ja", "hi", "ar", "fa"] as const;
export type ReportLocale = (typeof REPORT_LOCALES)[number];
export const REPORT_RTL = new Set<string>(["ar", "fa"]);
const PDF_LATIN = new Set<string>(["en", "es", "fr", "de"]);

export function resolveReportLocale(raw: string | null | undefined): ReportLocale {
  const base = String(raw ?? "").trim().toLowerCase().replace("_", "-").split("-")[0];
  return (REPORT_LOCALES as readonly string[]).includes(base) ? (base as ReportLocale) : "en";
}
export const pdfLocale = (l: ReportLocale): ReportLocale => (PDF_LATIN.has(l) ? l : "en");

type Dict = Record<string, string>;

/** Keys added on top of the original en/es table in report.ts, for en + es (the original table keeps its keys). */
const EN_ES_EXTRA: Record<"en" | "es", Dict> = {
  en: {
    estimateLabel: "Estimate — not realized revenue",
    note0: "Figures marked as estimates are projections from calls observed in Shadow Mode. They are not realized revenue and are not included in your ROI dashboards.",
    noteBlocked: "{n} call(s) were not analysed because consent requirements were not met.",
    noteNoTranscript: "{n} call(s) had no transcript, so Sarah could not review them.",
    avgTicket: "Average ticket", closeRate: "close rate", critical: "critical",
    formulaText: "estimated bookings = calls Sarah would have captured × close rate; estimated value = bookings × average ticket; range uses close rate ×0.6–×1.4 and ticket ×0.8–×1.2; capped at captured calls × average ticket.",
  },
  es: {
    estimateLabel: "Estimación — no son ingresos realizados",
    note0: "Las cifras marcadas como estimaciones son proyecciones de las llamadas observadas en el Modo Sombra. No son ingresos realizados y no se incluyen en tus paneles de ROI.",
    noteBlocked: "{n} llamada(s) no se analizaron porque no se cumplían los requisitos de consentimiento.",
    noteNoTranscript: "{n} llamada(s) no tenían transcripción, así que Sarah no pudo revisarlas.",
    avgTicket: "Ticket promedio", closeRate: "tasa de cierre", critical: "crítico",
    formulaText: "reservas estimadas = llamadas que Sarah habría captado × tasa de cierre; valor estimado = reservas × ticket promedio; el rango usa tasa de cierre ×0,6–×1,4 y ticket ×0,8–×1,2; limitado a llamadas captadas × ticket promedio.",
  },
};

const FULL: Record<Exclude<ReportLocale, "en" | "es">, Dict> = {
  fr: {
    title: "Mode Ombre — Preuve de valeur", sub: "Essai de 7 jours sans risque. Sarah a écouté ; elle n’a jamais parlé à un appelant.",
    seen: "Appels observés", unanswered: "Manqués / messagerie / abandonnés", afterHours: "Appels hors horaires", emergencies: "Urgences signalées",
    capture: "Appels que Sarah aurait pris", est: "Revenu estimé (fourchette)", readiness: "Score de préparation", mistakes: "Principales erreurs que Sarah aurait commises",
    none: "Aucune erreur enregistrée.", fixed: "Corrigé", open: "Ouvert", formula: "Comment cette estimation est calculée", checklist: "Liste de mise en service",
    forwarding: "Renvoi d’appels configuré", hours: "Horaires confirmés", emergency_rules: "Règles d’urgence confirmées", test_call: "Appel de test effectué",
    notScored: "Pas assez d’appels examinés pour calculer un score", noTicket: "Ajoutez votre ticket moyen pour voir une estimation en dollars", done: "Fait", todo: "À faire",
    point: "Estimation centrale", generated: "Généré", count: "Nombre", category: "Catégorie", status: "Statut", fix: "Comment cela a été corrigé",
    estimateLabel: "Estimation — pas un revenu réalisé",
    note0: "Les chiffres signalés comme estimations sont des projections issues des appels observés en Mode Ombre. Ce ne sont pas des revenus réalisés et ils ne figurent pas dans vos tableaux de bord de ROI.",
    noteBlocked: "{n} appel(s) n’ont pas été analysés car les conditions de consentement n’étaient pas remplies.",
    noteNoTranscript: "{n} appel(s) n’avaient pas de transcription ; Sarah n’a donc pas pu les examiner.",
    avgTicket: "Ticket moyen", closeRate: "taux de conclusion", critical: "critique",
    formulaText: "réservations estimées = appels que Sarah aurait pris × taux de conclusion ; valeur estimée = réservations × ticket moyen ; la fourchette utilise un taux de conclusion ×0,6–×1,4 et un ticket ×0,8–×1,2 ; plafonné à appels pris × ticket moyen.",
  },
  de: {
    title: "Schattenmodus — Wertnachweis", sub: "7 Tage risikofrei testen. Sarah hat zugehört; sie hat nie mit einem Anrufer gesprochen.",
    seen: "Beobachtete Anrufe", unanswered: "Verpasst / Mailbox / abgebrochen", afterHours: "Anrufe außerhalb der Geschäftszeiten", emergencies: "Gemeldete Notfälle",
    capture: "Anrufe, die Sarah angenommen hätte", est: "Geschätzter Umsatz (Spanne)", readiness: "Bereitschaftswert", mistakes: "Häufigste Fehler, die Sarah gemacht hätte",
    none: "Es wurden keine Fehler erfasst.", fixed: "Behoben", open: "Offen", formula: "So wird diese Schätzung berechnet", checklist: "Checkliste für den Livegang",
    forwarding: "Rufweiterleitung eingerichtet", hours: "Geschäftszeiten bestätigt", emergency_rules: "Notfallregeln bestätigt", test_call: "Testanruf durchgeführt",
    notScored: "Noch nicht genug geprüfte Anrufe für eine Bewertung", noTicket: "Tragen Sie Ihren durchschnittlichen Auftragswert ein, um eine Dollar-Schätzung zu sehen", done: "Erledigt", todo: "Offen",
    point: "Punktschätzung", generated: "Erstellt", count: "Anzahl", category: "Kategorie", status: "Status", fix: "Wie es behoben wurde",
    estimateLabel: "Schätzung — kein realisierter Umsatz",
    note0: "Als Schätzung gekennzeichnete Zahlen sind Hochrechnungen aus den im Schattenmodus beobachteten Anrufen. Sie sind kein realisierter Umsatz und fließen nicht in Ihre ROI-Dashboards ein.",
    noteBlocked: "{n} Anruf(e) wurden nicht analysiert, weil die Einwilligungsvoraussetzungen nicht erfüllt waren.",
    noteNoTranscript: "{n} Anruf(e) hatten kein Transkript, daher konnte Sarah sie nicht prüfen.",
    avgTicket: "Durchschnittlicher Auftragswert", closeRate: "Abschlussquote", critical: "kritisch",
    formulaText: "geschätzte Buchungen = Anrufe, die Sarah angenommen hätte × Abschlussquote; geschätzter Wert = Buchungen × durchschnittlicher Auftragswert; die Spanne nutzt Abschlussquote ×0,6–×1,4 und Auftragswert ×0,8–×1,2; begrenzt auf angenommene Anrufe × durchschnittlicher Auftragswert.",
  },
  zh: {
    title: "影子模式 — 价值证明", sub: "7 天无风险试用。Sarah 只旁听，从未与来电者交谈。",
    seen: "已观察来电", unanswered: "未接 / 语音留言 / 中途挂断", afterHours: "非营业时间来电", emergencies: "标记的紧急情况",
    capture: "Sarah 本可接住的来电", est: "预估收入（区间）", readiness: "就绪评分", mistakes: "Sarah 本会犯的主要错误",
    none: "未记录任何错误。", fixed: "已修复", open: "未解决", formula: "此预估的计算方式", checklist: "上线检查清单",
    forwarding: "已设置呼叫转移", hours: "已确认营业时间", emergency_rules: "已确认紧急规则", test_call: "已完成测试来电",
    notScored: "已审核的来电不足，暂无法评分", noTicket: "填写平均客单价即可查看金额预估", done: "完成", todo: "待办",
    point: "中间估值", generated: "生成时间", count: "数量", category: "类别", status: "状态", fix: "修复方式",
    estimateLabel: "预估值——并非已实现收入",
    note0: "标注为预估的数字，是根据影子模式中观察到的来电推算的。它们不是已实现收入，也不会计入您的 ROI 仪表盘。",
    noteBlocked: "有 {n} 通来电因未满足同意要求而未被分析。",
    noteNoTranscript: "有 {n} 通来电没有转写文本，Sarah 无法审核。",
    avgTicket: "平均客单价", closeRate: "成交率", critical: "严重",
    formulaText: "预估预约数 = Sarah 本可接住的来电 × 成交率；预估价值 = 预约数 × 平均客单价；区间采用成交率 ×0.6–×1.4 与客单价 ×0.8–×1.2；上限为接住的来电数 × 平均客单价。",
  },
  ja: {
    title: "シャドウモード — 効果検証", sub: "7 日間のリスクなしトライアル。Sarah は聞いていただけで、発信者とは一度も話していません。",
    seen: "確認した通話数", unanswered: "不在 / 留守番電話 / 切断", afterHours: "営業時間外の通話", emergencies: "緊急と判定した件数",
    capture: "Sarah が対応できたはずの通話", est: "推定売上（レンジ）", readiness: "準備スコア", mistakes: "Sarah がしていたはずの主なミス",
    none: "ミスは記録されていません。", fixed: "修正済み", open: "未解決", formula: "この推定の計算方法", checklist: "本番移行チェックリスト",
    forwarding: "着信転送を設定済み", hours: "営業時間を確認済み", emergency_rules: "緊急ルールを確認済み", test_call: "テスト通話を実施済み",
    notScored: "確認済みの通話が少なく、まだ採点できません", noTicket: "平均単価を入力すると金額の推定が表示されます", done: "完了", todo: "未対応",
    point: "中央推定値", generated: "作成日時", count: "件数", category: "カテゴリ", status: "状態", fix: "修正内容",
    estimateLabel: "推定値 — 実現した売上ではありません",
    note0: "推定と表示された数値は、シャドウモードで確認した通話からの予測です。実現した売上ではなく、ROI ダッシュボードにも含まれません。",
    noteBlocked: "同意要件を満たしていないため、{n} 件の通話は分析されませんでした。",
    noteNoTranscript: "{n} 件の通話は文字起こしがなく、Sarah は確認できませんでした。",
    avgTicket: "平均単価", closeRate: "成約率", critical: "重大",
    formulaText: "推定予約数 = Sarah が対応できたはずの通話 × 成約率、推定金額 = 予約数 × 平均単価。レンジは成約率 ×0.6〜×1.4、単価 ×0.8〜×1.2 を使用。上限は対応通話数 × 平均単価。",
  },
  hi: {
    title: "शैडो मोड — प्रूफ़ ऑफ़ वैल्यू", sub: "7 दिन का जोखिम-मुक्त ट्रायल। Sarah ने सिर्फ़ सुना; उसने किसी कॉलर से बात नहीं की।",
    seen: "देखी गई कॉल", unanswered: "छूटी / वॉइसमेल / अधूरी", afterHours: "कार्य-समय के बाद की कॉल", emergencies: "आपातकालीन कॉल",
    capture: "जो कॉल Sarah संभाल लेती", est: "अनुमानित राजस्व (सीमा)", readiness: "तैयारी स्कोर", mistakes: "Sarah की संभावित मुख्य गलतियाँ",
    none: "कोई गलती दर्ज नहीं हुई।", fixed: "ठीक किया गया", open: "खुला", formula: "यह अनुमान कैसे निकाला जाता है", checklist: "गो-लाइव चेकलिस्ट",
    forwarding: "कॉल फ़ॉरवर्डिंग सेट है", hours: "कार्य-समय की पुष्टि हुई", emergency_rules: "आपातकालीन नियमों की पुष्टि हुई", test_call: "टेस्ट कॉल हो चुकी",
    notScored: "स्कोर देने के लिए पर्याप्त समीक्षित कॉल नहीं हैं", noTicket: "डॉलर अनुमान देखने के लिए औसत टिकट जोड़ें", done: "पूरा", todo: "बाकी",
    point: "मध्य अनुमान", generated: "तैयार किया गया", count: "संख्या", category: "श्रेणी", status: "स्थिति", fix: "कैसे ठीक हुआ",
    estimateLabel: "अनुमान — वास्तविक राजस्व नहीं",
    note0: "अनुमान के रूप में चिह्नित आँकड़े शैडो मोड में देखी गई कॉल पर आधारित अनुमान हैं। ये वास्तविक राजस्व नहीं हैं और आपके ROI डैशबोर्ड में शामिल नहीं हैं।",
    noteBlocked: "{n} कॉल का विश्लेषण नहीं हुआ क्योंकि सहमति की शर्तें पूरी नहीं थीं।",
    noteNoTranscript: "{n} कॉल का ट्रांसक्रिप्ट नहीं था, इसलिए Sarah उनकी समीक्षा नहीं कर सकी।",
    avgTicket: "औसत टिकट", closeRate: "क्लोज़ रेट", critical: "गंभीर",
    formulaText: "अनुमानित बुकिंग = Sarah द्वारा संभाली जा सकने वाली कॉल × क्लोज़ रेट; अनुमानित मूल्य = बुकिंग × औसत टिकट; सीमा में क्लोज़ रेट ×0.6–×1.4 और टिकट ×0.8–×1.2 लिया जाता है; ऊपरी सीमा: संभाली गई कॉल × औसत टिकट।",
  },
  ar: {
    title: "وضع الظل — إثبات القيمة", sub: "تجربة لمدة 7 أيام بلا مخاطر. استمعت Sarah ولم تتحدث مع أي متصل.",
    seen: "المكالمات المرصودة", unanswered: "فائتة / بريد صوتي / منقطعة", afterHours: "مكالمات خارج ساعات العمل", emergencies: "حالات طارئة",
    capture: "مكالمات كانت Sarah ستلتقطها", est: "الإيرادات التقديرية (نطاق)", readiness: "درجة الجاهزية", mistakes: "أبرز الأخطاء التي كانت Sarah سترتكبها",
    none: "لم تُسجَّل أي أخطاء.", fixed: "تم الإصلاح", open: "مفتوح", formula: "كيف يُحسب هذا التقدير", checklist: "قائمة التفعيل",
    forwarding: "تم إعداد تحويل المكالمات", hours: "تم تأكيد ساعات العمل", emergency_rules: "تم تأكيد قواعد الطوارئ", test_call: "تم إجراء مكالمة تجريبية",
    notScored: "لا توجد مكالمات مراجَعة كافية لاحتساب الدرجة", noTicket: "أضف متوسط قيمة الطلب لعرض تقدير بالدولار", done: "تم", todo: "قيد التنفيذ",
    point: "التقدير المركزي", generated: "تاريخ الإنشاء", count: "العدد", category: "الفئة", status: "الحالة", fix: "كيف تم الإصلاح",
    estimateLabel: "تقدير — وليس إيرادًا محققًا",
    note0: "الأرقام المعلَّمة كتقديرات هي توقعات مبنية على المكالمات التي رُصدت في وضع الظل. وهي ليست إيرادًا محققًا ولا تدخل في لوحات العائد على الاستثمار لديك.",
    noteBlocked: "لم يتم تحليل {n} مكالمة لأن شروط الموافقة لم تُستوفَ.",
    noteNoTranscript: "لم يكن لدى {n} مكالمة نص مكتوب، لذلك لم تتمكن Sarah من مراجعتها.",
    avgTicket: "متوسط قيمة الطلب", closeRate: "معدل الإغلاق", critical: "حرج",
    formulaText: "الحجوزات التقديرية = المكالمات التي كانت Sarah ستلتقطها × معدل الإغلاق؛ القيمة التقديرية = الحجوزات × متوسط قيمة الطلب؛ يستخدم النطاق معدل إغلاق ×0.6–×1.4 وقيمة طلب ×0.8–×1.2؛ بحد أقصى المكالمات الملتقطة × متوسط قيمة الطلب.",
  },
  fa: {
    title: "حالت سایه — اثبات ارزش", sub: "آزمایش ۷ روزه بدون ریسک. Sarah فقط گوش داد و هرگز با تماس‌گیرنده‌ای صحبت نکرد.",
    seen: "تماس‌های مشاهده‌شده", unanswered: "بی‌پاسخ / پیام صوتی / رهاشده", afterHours: "تماس‌های خارج از ساعت کاری", emergencies: "موارد اضطراری",
    capture: "تماس‌هایی که Sarah پاسخ می‌داد", est: "درآمد برآوردی (بازه)", readiness: "امتیاز آمادگی", mistakes: "مهم‌ترین اشتباه‌هایی که Sarah مرتکب می‌شد",
    none: "هیچ اشتباهی ثبت نشد.", fixed: "رفع شد", open: "باز", formula: "این برآورد چگونه محاسبه می‌شود", checklist: "فهرست راه‌اندازی",
    forwarding: "انتقال تماس تنظیم شده", hours: "ساعت کاری تأیید شده", emergency_rules: "قوانین اضطراری تأیید شده", test_call: "تماس آزمایشی انجام شده",
    notScored: "تماس بررسی‌شده‌ی کافی برای امتیازدهی وجود ندارد", noTicket: "میانگین مبلغ سفارش را وارد کنید تا برآورد دلاری ببینید", done: "انجام شد", todo: "باقی‌مانده",
    point: "برآورد نقطه‌ای", generated: "زمان تولید", count: "تعداد", category: "دسته", status: "وضعیت", fix: "چگونه رفع شد",
    estimateLabel: "برآورد — درآمد محقق‌شده نیست",
    note0: "اعداد علامت‌خورده به‌عنوان برآورد، پیش‌بینی‌هایی از تماس‌های مشاهده‌شده در حالت سایه‌اند. آن‌ها درآمد محقق‌شده نیستند و در داشبوردهای ROI شما نمی‌آیند.",
    noteBlocked: "{n} تماس تحلیل نشد چون شرایط رضایت فراهم نبود.",
    noteNoTranscript: "{n} تماس متن پیاده‌شده نداشت و Sarah نتوانست آن‌ها را بررسی کند.",
    avgTicket: "میانگین مبلغ سفارش", closeRate: "نرخ نهایی‌شدن", critical: "بحرانی",
    formulaText: "رزروهای برآوردی = تماس‌هایی که Sarah پاسخ می‌داد × نرخ نهایی‌شدن؛ ارزش برآوردی = رزروها × میانگین مبلغ سفارش؛ بازه از نرخ نهایی‌شدن ×۰٫۶ تا ×۱٫۴ و مبلغ سفارش ×۰٫۸ تا ×۱٫۲ استفاده می‌کند؛ سقف: تماس‌های پاسخ‌داده‌شده × میانگین مبلغ سفارش.",
  },
};

/** All strings except the original en/es table that stays in report.ts. */
export const EXTRA_STRINGS: Record<string, Dict> = { ...EN_ES_EXTRA, ...FULL };

export function localizedString(locale: string, key: string): string | undefined {
  const l = resolveReportLocale(locale);
  return EXTRA_STRINGS[l]?.[key];
}

const EN_NOTE0 = EN_ES_EXTRA.en.note0;
const fill = (s: string, n: string) => s.split("{n}").join(n);

/** Translate one payload note at render time; text of unknown shape is returned untouched. */
export function localizeNote(note: string, locale: string): string {
  const l = resolveReportLocale(locale);
  if (l === "en") return note;
  const d = EXTRA_STRINGS[l];
  if (!d) return note;
  if (note === EN_NOTE0) return d.note0;
  let m = /^(\d{1,7}) call\(s\) were not analysed because consent requirements were not met\.$/.exec(note);
  if (m) return fill(d.noteBlocked, m[1]);
  m = /^(\d{1,7}) call\(s\) had no transcript, so Sarah could not review them\.$/.exec(note);
  if (m) return fill(d.noteNoTranscript, m[1]);
  return note;
}

export function localizedFormula(formula: string, locale: string): string {
  const l = resolveReportLocale(locale);
  return l !== "en" && formula.startsWith("estimated bookings =") ? (EXTRA_STRINGS[l]?.formulaText ?? formula) : formula;
}
