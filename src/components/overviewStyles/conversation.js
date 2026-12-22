/* eslint-disable */
// Generated 1:1 from Vireek_Conversation_First.html; sample data removed.
export function mount(host, ext) {
  host.innerHTML = '<div id="vk-root"><div id="app"></div></div><div id="vk-drawer" class="vk-drawer" data-open="false" aria-hidden="true"><div class="vk-scrim" data-act="close"></div><div class="vk-panel" role="dialog" aria-modal="true" aria-labelledby="vk-dt" tabindex="-1"></div></div><div id="vk-toast" role="status" aria-live="polite"></div>';
  const ac = new AbortController(); let VK_;
  const listen = (n, f) => host.addEventListener(n, f, { signal: ac.signal });
  host.lang = ext.lang; host.dir = ext.lang === 'fa' ? 'rtl' : 'ltr';

/* ==========================================================================
   ENGINE: identical in all six files.
   DATA, i18n, Sarah Orb, charts, table, drawer, state switch, theme, language.
   Each style only supplies view(), skeleton() and new() through VK.mount().
   ========================================================================== */
(function () {
  "use strict";

  /* ---------- DATA (one object, same numbers in every file) ---------- */
  var DATA = ext.data;
  /* ---------- i18n ---------- */
  var I18N = {
    en: {
      preview: "Preview", "bar.state": "State",
      "mode.new": "New", "mode.active": "Active", "mode.error": "Error", "mode.loading": "Loading",
      "theme.toLight": "Light", "theme.toDark": "Dark", "lang.other": "فارسی",
      today: "Today", live: "Live", liveNow: "Live now", openQueue: "Open queue",
      waiting: "{n} items are waiting for you", sarahLive: "Sarah is live",
      "kpi.answered": "Calls answered", "kpi.booked": "Jobs booked", "kpi.emergency": "Emergencies", "kpi.recovered": "Recovered revenue",
      "kpi.vsYesterday": "vs. yesterday", "kpi.thisWeek": "this week", "kpi.today": "today",
      "sec.volume": "Call volume, last 30 days", numbers: "By the numbers", "ring.rate": "Answer rate", "ring.booked": "Booked share", "ring.after": "After-hours covered", "ring.note": "Last 30 days", "legend.current": "Last 30 days", "legend.previous": "Previous 30 days",
      "sec.heat": "When calls come in", "heat.sub": "Calls by weekday and time of day, last 30 days",
      "sec.outcomes": "How calls ended", "outcomes.sub": "Last 30 days",
      "sec.after": "After-hours missed calls", "after.before": "Before Sarah", "after.with": "With Sarah", "after.unit": "missed per week",
      "sec.recent": "Recent calls", "recent.count": "Showing {a} of {b} calls today",
      "col.time": "Time", "col.caller": "Caller", "col.topic": "Topic", "col.outcome": "Outcome", "col.duration": "Duration", "col.value": "Est. value",
      sortBy: "Sort by", asc: "ascending", desc: "descending",
      "outcome.booked": "Booked", "outcome.info": "Info", "outcome.spam": "Spam", "outcome.transferred": "Transferred", emergency: "Emergency",
      "sec.attention": "Needs your attention", age: "{n} min ago",
      "sec.briefing": "Daily briefing", "briefing.sub": "Delivered every morning", "sev.attention": "Needs attention", byline: "From Sarah",
      "sec.system": "System status", "sys.phone": "Business line", "sys.integrations": "Integrations", "sys.synced": "Synced {time}", "sys.unverified": "Not verified", "sys.live": "Live",
      "banner.title": "Some figures could not be loaded, so the numbers below may be incomplete.",
      "banner.detail": "Could not run health checks. We could not verify your integrations.",
      retry: "Retry", loading: "Loading your dashboard",
      "table.show": "Show table", "chart.show": "Show chart",
      "new.title": "Get Sarah answering your phone", "new.next": "Up next: Forward your business line to Sarah", "new.cta": "Set up forwarding",
      "new.s1": "Name your business", "new.s2": "Set business hours", "new.s3": "Connect your calendar", "new.s4": "Forward your business line",
      "new.progress": "{a} of {b} done",
      "empty.leak": "Leak Report: waiting for your first calls", "empty.table": "No calls yet. Calls Sarah answers will appear here.", "empty.queue": "Nothing needs you right now.",
      "drawer.back": "Back", "drawer.call": "Call details", "drawer.summary": "Summary", "drawer.transcript": "Conversation",
      "who.sarah": "Sarah", "who.caller": "Caller", marked: "Marked as handled",
      "orb.idle": "Idle", "orb.listening": "Listening", "orb.thinking": "Thinking", "orb.speaking": "Speaking", "orb.handoff": "Handing off", "orb.emergency": "Emergency", "orb.offline": "Offline",
      "sum.volume": "Daily call volume for the last 30 days: {total} calls, {change} compared with the previous 30 days. Busiest day was {day} with {v} calls.",
      "sum.up": "up {p}", "sum.heat": "Calls by weekday and time of day. Busiest slot: {day}, {from} to {to}, with {v} calls.",
      "sum.out": "Call outcomes over 30 days: {b} booked, {i} info, {s} spam, {t} transferred.",
      "sum.after": "After-hours missed calls per week fell from {a} to {b}.",
      "recoveredHint": "from calls that would have gone to voicemail",
      "days.short": "Mon,Tue,Wed,Thu,Fri,Sat,Sun", "range": "{a} to {b}", "keys.queue": "Open queue", "keys.rows": "Move between rows", "keys.open": "Open", "keys.close": "Close", "search": "Search calls"
    },
    fa: {
      preview: "پیش‌نمایش", "bar.state": "حالت",
      "mode.new": "جدید", "mode.active": "فعال", "mode.error": "خطا", "mode.loading": "بارگذاری",
      "theme.toLight": "روشن", "theme.toDark": "تیره", "lang.other": "English",
      today: "امروز", live: "زنده", liveNow: "هم‌اکنون زنده", openQueue: "باز کردن صف",
      waiting: "{n} مورد منتظر شماست", sarahLive: "Sarah آنلاین است",
      "kpi.answered": "تماس‌های پاسخ‌داده‌شده", "kpi.booked": "کار رزروشده", "kpi.emergency": "اورژانس", "kpi.recovered": "درآمد بازیابی‌شده",
      "kpi.vsYesterday": "نسبت به دیروز", "kpi.thisWeek": "این هفته", "kpi.today": "امروز",
      "sec.volume": "حجم تماس، ۳۰ روز اخیر", numbers: "در یک نگاه", "ring.rate": "نرخ پاسخ", "ring.booked": "سهم رزرو", "ring.after": "پوشش خارج از ساعت کاری", "ring.note": "۳۰ روز اخیر", "legend.current": "۳۰ روز اخیر", "legend.previous": "۳۰ روز قبل‌تر",
      "sec.heat": "زمان ورود تماس‌ها", "heat.sub": "تماس‌ها بر اساس روز هفته و ساعت، ۳۰ روز اخیر",
      "sec.outcomes": "نتیجه‌ی تماس‌ها", "outcomes.sub": "۳۰ روز اخیر",
      "sec.after": "تماس‌های بی‌پاسخ خارج از ساعت کاری", "after.before": "قبل از Sarah", "after.with": "با Sarah", "after.unit": "بی‌پاسخ در هفته",
      "sec.recent": "تماس‌های اخیر", "recent.count": "نمایش {a} از {b} تماس امروز",
      "col.time": "زمان", "col.caller": "تماس‌گیرنده", "col.topic": "موضوع", "col.outcome": "نتیجه", "col.duration": "مدت", "col.value": "ارزش تخمینی",
      sortBy: "مرتب‌سازی بر اساس", asc: "صعودی", desc: "نزولی",
      "outcome.booked": "رزرو شد", "outcome.info": "اطلاعات", "outcome.spam": "اسپم", "outcome.transferred": "منتقل شد", emergency: "اورژانس",
      "sec.attention": "نیازمند توجه شما", age: "{n} دقیقه پیش",
      "sec.briefing": "گزارش روزانه", "briefing.sub": "هر صبح ارسال می‌شود", "sev.attention": "نیازمند توجه", byline: "از طرف Sarah",
      "sec.system": "وضعیت سیستم", "sys.phone": "خط کسب‌وکار", "sys.integrations": "یکپارچه‌سازی‌ها", "sys.synced": "همگام‌سازی {time}", "sys.unverified": "تأییدنشده", "sys.live": "زنده",
      "banner.title": "برخی ارقام بارگذاری نشدند؛ بنابراین ممکن است عددهای زیر ناقص باشند.",
      "banner.detail": "بررسی سلامت سیستم انجام نشد. یکپارچه‌سازی‌های شما تأیید نشدند.",
      retry: "تلاش دوباره", loading: "در حال بارگذاری داشبورد",
      "table.show": "نمایش جدول", "chart.show": "نمایش نمودار",
      "new.title": "Sarah را پای تلفن‌تان بنشانید", "new.next": "قدم بعدی: خط کسب‌وکارتان را به Sarah منتقل کنید", "new.cta": "راه‌اندازی انتقال تماس",
      "new.s1": "نام کسب‌وکار را وارد کنید", "new.s2": "ساعت کاری را تنظیم کنید", "new.s3": "تقویم را وصل کنید", "new.s4": "خط کسب‌وکار را منتقل کنید",
      "new.progress": "{a} از {b} انجام شد",
      "empty.leak": "گزارش نشت: منتظر اولین تماس‌های شما", "empty.table": "هنوز تماسی نیست. تماس‌هایی که Sarah پاسخ می‌دهد اینجا نمایش داده می‌شود.", "empty.queue": "فعلاً چیزی منتظر شما نیست.",
      "drawer.back": "بازگشت", "drawer.call": "جزئیات تماس", "drawer.summary": "خلاصه", "drawer.transcript": "مکالمه",
      "who.sarah": "Sarah", "who.caller": "تماس‌گیرنده", marked: "به‌عنوان انجام‌شده ثبت شد",
      "orb.idle": "آماده", "orb.listening": "در حال گوش دادن", "orb.thinking": "در حال فکر", "orb.speaking": "در حال صحبت", "orb.handoff": "در حال انتقال", "orb.emergency": "اورژانس", "orb.offline": "آفلاین",
      "sum.volume": "حجم روزانه‌ی تماس در ۳۰ روز اخیر: {total} تماس، {change} نسبت به ۳۰ روز قبل. شلوغ‌ترین روز {day} با {v} تماس بود.",
      "sum.up": "{p} افزایش", "sum.heat": "تماس‌ها بر اساس روز هفته و ساعت. شلوغ‌ترین بازه: {day}، {from} تا {to}، با {v} تماس.",
      "sum.out": "نتیجه‌ی تماس‌ها در ۳۰ روز: {b} رزرو، {i} اطلاعات، {s} اسپم، {t} منتقل‌شده.",
      "sum.after": "تماس‌های بی‌پاسخ خارج از ساعت کاری در هفته از {a} به {b} رسید.",
      "recoveredHint": "از تماس‌هایی که به پیام‌گیر می‌رفتند",
      "days.short": "دوشنبه,سه‌شنبه,چهارشنبه,پنجشنبه,جمعه,شنبه,یکشنبه", "range": "{a} تا {b}", "keys.queue": "باز کردن صف", "keys.rows": "جابه‌جایی بین ردیف‌ها", "keys.open": "باز کردن", "keys.close": "بستن", "search": "جست‌وجوی تماس‌ها"
    }
  };

  /* ---------- state ---------- */
  var S = { mode: "active", lang: "en", theme: null, darkFirst: false, drawer: null, tables: {}, done: {}, sort: { key: "time", dir: "desc" }, selected: "c1", orbPreview: null };
  var CFG = null, REG = {}, t0 = Date.now(), lastFocusKey = null;

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || host).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || host).querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function t(k, a) {
    var v = I18N[S.lang][k]; if (v == null) v = I18N.en[k]; if (v == null) return k;
    return a ? v.replace(/\{(\w+)\}/g, function (m, x) { return a[x] != null ? a[x] : m; }) : v;
  }
  function L(o) { return o[S.lang] || o.en; }
  function loc() { return S.lang === "fa" ? "fa-IR" : "en-US"; }
  function n(x, o) { return new Intl.NumberFormat(loc(), o || {}).format(x); }
  function pct(x, d) { return n(x, { style: "percent", maximumFractionDigits: d || 0 }); }
  function money(x) { return S.lang === "fa" ? n(x) + " دلار" : "$" + n(x); }
  function fmtDate(dt, o) { return new Intl.DateTimeFormat(S.lang === "fa" ? "fa-IR-u-ca-gregory" : "en-US", Object.assign({ timeZone: "UTC" }, o)).format(dt); }
  function dayDate(base, i) { return new Date(Date.UTC(base[0], base[1] - 1, base[2] + i)); }
  function clock(h, m) { return fmtDate(new Date(Date.UTC(DATA.now.y, DATA.now.mo - 1, DATA.now.d, h, m)), { hour: "numeric", minute: "2-digit", hour12: true }); }
  function dateline() { return fmtDate(new Date(Date.UTC(DATA.now.y, DATA.now.mo - 1, DATA.now.d)), { weekday: "long", month: "long", day: "numeric" }) + " · " + clock(DATA.now.h, DATA.now.m); }
  function dur(sec) { var m = Math.floor(sec / 60), s = sec % 60; return n(m) + ":" + (S.lang === "fa" ? n(Math.floor(s / 10)) + n(s % 10) : (s < 10 ? "0" : "") + s); }
  function dayNames() { return t("days.short").split(","); }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function waiting() { return t("waiting", { n: n(DATA.queue.length) }); }
  function vols() {
    var c = DATA.volume.current, p = DATA.volume.previous, total = sum(c), prevTotal = sum(p), peak = 0;
    c.forEach(function (v, i) { if (v > c[peak]) peak = i; });
    return { total: total, prevTotal: prevTotal, change: (total - prevTotal) / prevTotal, peak: peak, peakV: c[peak] };
  }
  function heatPeak() {
    var best = { v: -1, r: 0, c: 0 };
    DATA.heat.cells.forEach(function (row, r) { row.forEach(function (v, c) { if (v > best.v) best = { v: v, r: r, c: c }; }); });
    return best;
  }

  /* ---------- icons (lucide-style, inline) ---------- */
  var IC = {
    "arrow-right": '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    "arrow-left": '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-up": '<path d="m18 15-6-6-6 6"/>',
    sort: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    command: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    dollar: '<line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    transfer: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    "cal-check": '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'
  };
  function icon(name, size, cls) {
    return '<svg class="vk-ic' + (cls ? " " + cls : "") + '" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (IC[name] || "") + "</svg>";
  }
  var OUT_ICON = { booked: "cal-check", info: "info", spam: "ban", transferred: "transfer" };

  /* ---------- Sarah Orb: 7 states, 7 different silhouettes ---------- */
  var ORB_H = {
    idle: [.14, .22, .30, .36, .30, .22, .14],
    listening: [.55, .70, .45, .18, .45, .70, .55],
    thinking: [.15, .25, .35, .45, .55, .65, .75],
    speaking: [.30, .50, .70, .92, .70, .50, .30],
    handoff: [.75, .65, .55, .45, .35, .25, .15],
    emergency: [.80, .80, .80, .80, .80, .80, .80],
    offline: [.06, .06, .06, .06, .06, .06, .06]
  };
  function orb(state, size, o) {
    o = o || {};
    state = ORB_H[state] ? state : "idle";
    var small = size <= 24, hs = ORB_H[state], idx = small ? [2, 3, 4] : [0, 1, 2, 3, 4, 5, 6];
    var bw = small ? 6 : 3.4, gap = small ? 9 : 5.4, mid = idx.length / 2 - .5, cy = 24, mh = small ? 36 : 30;
    var label = o.label !== false ? ' role="img" aria-label="Sarah, ' + esc(t("orb." + state)) + '"' : ' aria-hidden="true"';
    var s = '<svg class="vk-orb vk-orb--' + state + '" width="' + size + '" height="' + size + '" viewBox="0 0 48 48"' + label + ' focusable="false">';
    if (!small) {
      if (state === "emergency") s += '<circle cx="24" cy="24" r="21.5" style="fill:rgb(var(--danger-subtle));stroke:rgb(var(--danger-graphic));stroke-width:3"/>';
      else if (state === "offline") s += '<circle cx="24" cy="24" r="22.5" style="fill:rgb(var(--bg-tertiary));stroke:rgb(var(--border-strong));stroke-width:1"/>';
      else s += '<circle cx="24" cy="24" r="22.5" style="fill:rgb(var(--cta-subtle));stroke:rgb(var(--cta-subtle-border));stroke-width:1"/>';
    }
    idx.forEach(function (bi, k) {
      var h = Math.max(bw, hs[bi] * mh), x = 24 + (k - mid) * gap - bw / 2, y = cy - h / 2;
      var isMid = bi === 3, fill = state === "emergency" ? "--danger-graphic" : state === "offline" ? "--graphic-muted" : isMid ? "--accent-fill" : "--cta-fill";
      s += '<rect class="vk-bar-el" x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + bw + '" height="' + h.toFixed(2) + '" rx="' + (bw / 2) + '" style="fill:rgb(var(' + fill + '));animation-delay:' + (k * 90) + 'ms"/>';
    });
    if (state === "offline") s += '<path d="M14 35 34 13" style="stroke:rgb(var(--graphic-muted));stroke-width:2.2;stroke-linecap:round;fill:none"/>';
    return s + "</svg>";
  }
  function liveBadge() { return '<span class="vk-live"><span class="vk-live-dot" aria-hidden="true"></span>' + esc(t("live")) + "</span>"; }

  /* ---------- small graphics ---------- */
  function spark(vals, w, h, o) {
    o = o || {}; var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals), r = (max - min) || 1, p = 3;
    var pts = vals.map(function (v, i) { return [p + (w - 2 * p) * i / (vals.length - 1), p + (h - 2 * p) * (1 - (v - min) / r)]; });
    var d = pts.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join(" ");
    var last = pts[pts.length - 1], s = '<svg class="vk-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" focusable="false">';
    if (o.area) s += '<path d="' + d + " L" + last[0].toFixed(1) + " " + (h - p) + " L" + p + " " + (h - p) + 'Z" style="fill:currentColor;opacity:.12"/>';
    s += '<path d="' + d + '" style="fill:none;stroke:currentColor;stroke-width:' + (o.sw || 1.5) + ';stroke-linecap:round;stroke-linejoin:round"/>';
    return s + '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4" style="fill:currentColor"/></svg>';
  }

  /* ---------- KPI model ---------- */
  function kpis() {
    var err = S.mode === "error", k = DATA.kpi;
    return [
      { key: "answered", label: t("kpi.answered"), raw: k.answered.value, value: n(k.answered.value), delta: "+" + n(k.answered.delta), deltaText: t("kpi.vsYesterday"), spark: k.answered.spark, icon: "phone" },
      { key: "booked", label: t("kpi.booked"), raw: k.booked.value, value: n(k.booked.value), sub: t("kpi.today"), spark: k.booked.spark, icon: "cal-check" },
      { key: "emergency", label: t("kpi.emergency"), raw: k.emergency.value, value: n(k.emergency.value), sub: t("kpi.today"), spark: k.emergency.spark, urgent: true, icon: "alert" },
      { key: "recovered", label: t("kpi.recovered"), raw: k.recovered.value, value: err ? "\u2014" : money(k.recovered.value), sub: t("kpi.thisWeek"), spark: k.recovered.spark, missing: err, icon: "dollar" }
    ];
  }
  function emptyKpis() { return kpis().map(function (k) { k.value = "\u2014"; k.raw = 0; k.delta = null; k.sub = null; k.spark = null; k.missing = true; return k; }); }

  /* ---------- charts: SVG is drawn at the measured pixel width so text stays 12px+ ---------- */
  function sumVolume() {
    var v = vols();
    return t("sum.volume", { total: n(v.total), change: t("sum.up", { p: pct(v.change, 1) }), day: fmtDate(dayDate(DATA.volume.start, v.peak), { month: "long", day: "numeric" }), v: n(v.peakV) });
  }
  function sumHeat() {
    var p = heatPeak(), hs = DATA.heat.hours;
    return t("sum.heat", { day: dayNames()[p.r], from: n(hs[p.c]), to: n(hs[p.c] + 2), v: n(p.v) });
  }
  function outLabel(k) { return t("outcome." + k); }
  function sumOut() { var o = {}; DATA.outcomes.forEach(function (x) { o[x.k] = n(x.v); }); return t("sum.out", { b: o.booked, i: o.info, s: o.spam, t: o.transferred }); }
  function sumAfter() { return t("sum.after", { a: n(DATA.after.before), b: n(DATA.after.after) }); }

  function plotVolume(w, o) {
    var v = DATA.volume, cur = v.current, prev = v.previous, N = cur.length, h = o.h, vr = o.variant;
    var padL = o.padL != null ? o.padL : 34, padR = 6, padT = o.padT != null ? o.padT : 10, padB = 26;
    var iw = w - padL - padR, ih = h - padT - padB, max = DATA.volume.max, slot = iw / N;
    var cx = function (i) { return padL + slot * (i + .5); }, Y = function (x) { return padT + ih * (1 - x / max); };
    var ticks = o.ticks || [0, DATA.volume.max / 2, DATA.volume.max], s = [];
    s.push('<svg class="vk-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(sumVolume()) + '" focusable="false">');
    if (vr !== "wave") ticks.forEach(function (tk) {
      var y = Y(tk);
      if (o.grid !== false || tk === 0) s.push('<line class="vk-gl' + (tk === 0 ? " vk-gl--base" : "") + '" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>');
      s.push('<text class="vk-ax" x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + n(tk) + "</text>");
    });
    if (vr === "area" || o.weeks) for (var wk = 3; wk < N; wk += 7) s.push('<line class="vk-gl vk-gl--v" x1="' + (padL + slot * wk).toFixed(1) + '" x2="' + (padL + slot * wk).toFixed(1) + '" y1="' + padT + '" y2="' + Y(0).toFixed(1) + '"/>');
    var xi = w < 420 ? [0, 10, 20, 29] : [0, 7, 14, 21, 29];
    xi.forEach(function (i, k) {
      var anc = k === 0 ? "start" : k === xi.length - 1 ? "end" : "middle", x = k === 0 ? padL : k === xi.length - 1 ? w - padR : cx(i);
      s.push('<text class="vk-ax" x="' + x.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="' + anc + '">' + esc(fmtDate(dayDate(v.start, i), { month: "short", day: "numeric" })) + "</text>");
    });
    function tip(i) { return fmtDate(dayDate(v.start, i), { month: "short", day: "numeric" }) + ": " + n(cur[i]) + " (" + n(prev[i]) + ")"; }
    var path = function (a) { return a.map(function (val, i) { return (i ? "L" : "M") + cx(i).toFixed(1) + " " + Y(val).toFixed(1); }).join(" "); };
    if (vr === "line" || vr === "area") {
      s.push('<path d="' + path(prev) + '" class="vk-s-prev"/>');
      if (vr === "area") s.push('<path d="' + path(cur) + " L" + cx(N - 1).toFixed(1) + " " + Y(0).toFixed(1) + " L" + cx(0).toFixed(1) + " " + Y(0).toFixed(1) + 'Z" class="vk-s-area"/>');
      s.push('<path d="' + path(cur) + '" class="vk-s-cur"/>');
      s.push('<circle cx="' + cx(N - 1).toFixed(1) + '" cy="' + Y(cur[N - 1]).toFixed(1) + '" r="4.5" class="vk-s-live"/>');
      if (vr === "area") s.push('<line class="vk-s-cross" x1="' + cx(N - 1).toFixed(1) + '" x2="' + cx(N - 1).toFixed(1) + '" y1="' + padT + '" y2="' + Y(0).toFixed(1) + '"/>');
      if (o.annotate) {
        var a = v.note, ax = cx(a.i), ay = Y(cur[a.i]);
        s.push('<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="3" class="vk-s-pt"/>');
        s.push('<path class="vk-hand" d="M' + (ax - 34).toFixed(1) + " " + (ay - 22).toFixed(1) + " q 18 -3 29 14 q 2 3 3 6\"/>");
        s.push('<path class="vk-hand" d="M' + (ax - 2).toFixed(1) + " " + (ay - 2).toFixed(1) + " l -7 -3 M" + (ax - 2).toFixed(1) + " " + (ay - 2).toFixed(1) + ' l -2 -8"/>');
        s.push('<text class="vk-note" x="' + (ax - 38).toFixed(1) + '" y="' + (ay - 22).toFixed(1) + '" text-anchor="end">' + esc(L(a)) + "</text>");
      }
    } else if (vr === "bars") {
      var bw = Math.max(4, slot * .58);
      cur.forEach(function (val, i) {
        s.push('<rect x="' + (cx(i) - bw / 2).toFixed(1) + '" y="' + Y(val).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (Y(0) - Y(val)).toFixed(1) + '" rx="' + (bw / 2).toFixed(1) + '" class="' + (i === N - 1 ? "vk-b-live" : "vk-b-cur") + '"><title>' + esc(tip(i)) + "</title></rect>");
        s.push('<line x1="' + (cx(i) - bw / 2).toFixed(1) + '" x2="' + (cx(i) + bw / 2).toFixed(1) + '" y1="' + Y(prev[i]).toFixed(1) + '" y2="' + Y(prev[i]).toFixed(1) + '" class="vk-b-prev"/>');
      });
    } else if (vr === "steps") {
      cur.forEach(function (val, i) {
        s.push('<rect x="' + (padL + slot * i).toFixed(1) + '" y="' + Y(val).toFixed(1) + '" width="' + slot.toFixed(2) + '" height="' + (Y(0) - Y(val)).toFixed(1) + '" class="' + (i === N - 1 ? "vk-b-live" : "vk-b-cur") + ' vk-b-flat"><title>' + esc(tip(i)) + "</title></rect>");
      });
      var d = "M" + padL.toFixed(1) + " " + Y(prev[0]).toFixed(1);
      prev.forEach(function (val, i) { d += " H" + (padL + slot * (i + 1)).toFixed(1); if (i < N - 1) d += " V" + Y(prev[i + 1]).toFixed(1); });
      s.push('<path d="' + d + '" class="vk-s-step"/>');
    } else if (vr === "wave") {
      var cy = padT + ih / 2, half = ih / 2, sw = Math.max(2.5, Math.min(7, slot * .5));
      cur.forEach(function (val, i) {
        var ph = prev[i] / max * half;
        s.push('<line x1="' + cx(i).toFixed(1) + '" x2="' + cx(i).toFixed(1) + '" y1="' + (cy - ph).toFixed(1) + '" y2="' + (cy + ph).toFixed(1) + '" class="vk-w-prev" style="stroke-width:' + sw.toFixed(1) + '"/>');
      });
      cur.forEach(function (val, i) {
        var lh = val / max * half;
        s.push('<line x1="' + cx(i).toFixed(1) + '" x2="' + cx(i).toFixed(1) + '" y1="' + (cy - lh).toFixed(1) + '" y2="' + (cy + lh).toFixed(1) + '" class="' + (i === N - 1 ? "vk-w-live" : "vk-w-cur") + '" style="stroke-width:' + sw.toFixed(1) + '"><title>' + esc(tip(i)) + "</title></line>");
      });
      s.push('<line class="vk-gl" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + cy.toFixed(1) + '" y2="' + cy.toFixed(1) + '"/>');
    }
    return s.join("") + "</svg>";
  }

  function heatH(o) { var ch = o.cellH || 24, g = o.gap != null ? o.gap : 3; return 7 * ch + 6 * g + 2 + 24; }
  function heatLevel(v, max) { var r = v / max; return r < .06 ? 0 : r < .25 ? 1 : r < .5 ? 2 : r < .75 ? 3 : 4; }
  function plotHeat(w, o) {
    var hd = DATA.heat, cols = 12, rows = 7, g = o.gap != null ? o.gap : 3, padL = o.padL || 58, padR = 2, padT = 2, ch = o.cellH || 24, h = heatH(o);
    var cw = (w - padL - padR - g * (cols - 1)) / cols, max = DATA.heat.max, days = dayNames();
    var s = ['<svg class="vk-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(sumHeat()) + '" focusable="false">'];
    hd.cells.forEach(function (row, r) {
      var y = padT + r * (ch + g);
      s.push('<text class="vk-ax" x="' + (padL - 8) + '" y="' + (y + ch / 2 + 4).toFixed(1) + '" text-anchor="end">' + esc(days[r]) + "</text>");
      row.forEach(function (v, c) {
        var x = padL + c * (cw + g), lv = heatLevel(v, max), tip = days[r] + " " + t("range", { a: n(hd.hours[c]), b: n(hd.hours[c] + 2) }) + ": " + n(v);
        if (o.shape === "circle") {
          var rr = Math.min(cw, ch) / 2; s.push('<circle cx="' + (x + cw / 2).toFixed(1) + '" cy="' + (y + ch / 2).toFixed(1) + '" r="' + rr.toFixed(1) + '" class="vk-h vk-h' + lv + '"><title>' + esc(tip) + "</title></circle>");
        } else if (o.shape === "wave") {
          var bh = Math.max(3, v / max * ch), bw = Math.max(3, Math.min(cw * .5, 7));
          s.push('<rect x="' + (x + cw / 2 - bw / 2).toFixed(1) + '" y="' + (y + ch / 2 - bh / 2).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="' + (bw / 2).toFixed(1) + '" class="vk-h vk-h' + Math.max(lv, 1) + '"><title>' + esc(tip) + "</title></rect>");
        } else {
          s.push('<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + cw.toFixed(1) + '" height="' + ch + '" rx="' + (o.radius != null ? o.radius : 3) + '" class="vk-h vk-h' + lv + '"><title>' + esc(tip) + "</title></rect>");
        }
      });
    });
    hd.hours.forEach(function (hr, c) {
      if (c % 2) return;
      s.push('<text class="vk-ax" x="' + (padL + c * (cw + g) + cw / 2).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle">' + n(hr) + "</text>");
    });
    return s.join("") + "</svg>";
  }

  var PLOT = { volume: plotVolume, heat: plotHeat };
  function altHTML(id) {
    var r = ['<div class="vk-alt-scroll"><table class="vk-alt-table">'];
    if (id === "volume") {
      var v = DATA.volume;
      r.push("<thead><tr><th scope=col>" + esc(t("col.time")) + "</th><th scope=col>" + esc(t("legend.current")) + "</th><th scope=col>" + esc(t("legend.previous")) + "</th></tr></thead><tbody>");
      v.current.forEach(function (c, i) { r.push("<tr><th scope=row>" + esc(fmtDate(dayDate(v.start, i), { month: "short", day: "numeric" })) + "</th><td>" + n(c) + "</td><td>" + n(v.previous[i]) + "</td></tr>"); });
    } else if (id === "heat") {
      r.push("<thead><tr><td></td>" + DATA.heat.hours.map(function (hr) { return "<th scope=col>" + n(hr) + "</th>"; }).join("") + "</tr></thead><tbody>");
      DATA.heat.cells.forEach(function (row, i) { r.push("<tr><th scope=row>" + esc(dayNames()[i]) + "</th>" + row.map(function (x) { return "<td>" + n(x) + "</td>"; }).join("") + "</tr>"); });
    } else if (id === "outcomes") {
      r.push("<tbody>"); DATA.outcomes.forEach(function (x) { r.push("<tr><th scope=row>" + esc(outLabel(x.k)) + "</th><td>" + n(x.v) + "</td></tr>"); });
    } else {
      r.push("<tbody><tr><th scope=row>" + esc(t("after.before")) + "</th><td>" + n(DATA.after.before) + "</td></tr><tr><th scope=row>" + esc(t("after.with")) + "</th><td>" + n(DATA.after.after) + "</td></tr>");
    }
    return r.join("") + "</tbody></table></div>";
  }
  /* figure = plot (or the alternative table) + visible summary + toggle */
  function figure(id, kind, o, summary) {
    REG[id] = { kind: kind, o: o };
    var showT = !!S.tables[id], hgt = kind === "heat" ? heatH(o) : o.h;
    return '<figure class="vk-fig" data-fig="' + id + '"><div class="vk-plot" dir="ltr" data-plot="' + id + '" style="height:' + hgt + 'px"' + (showT ? " hidden" : "") + "></div>" +
      '<div class="vk-alt"' + (showT ? "" : " hidden") + ">" + (showT ? altHTML(id) : "") + "</div>" +
      '<figcaption class="vk-figcap"><span class="vk-sum">' + esc(summary) + "</span>" + tableToggle(id) + "</figcaption></figure>";
  }
  function tableToggle(id) {
    var on = !!S.tables[id];
    return '<button type="button" class="vk-link" data-act="toggle-table" data-id="' + id + '" data-fk="tt:' + id + '" aria-pressed="' + on + '">' + icon(on ? "chart" : "table", 16) + "<span>" + esc(t(on ? "chart.show" : "table.show")) + "</span></button>";
  }
  function fitPlots() {
    $$(".vk-plot").forEach(function (el) {
      var r = REG[el.getAttribute("data-plot")]; if (!r || el.hidden) return;
      var w = Math.floor(el.clientWidth); if (w < 120) return;
      el.innerHTML = PLOT[r.kind](w, r.o);
    });
  }
  function volumeFigure(o) { o.h = o.h || 200; return figure("volume", "volume", o, sumVolume()); }
  function heatFigure(o) { return figure("heat", "heat", o, sumHeat()); }
  function volLegend(variant) {
    return '<ul class="vk-lg" data-v="' + (variant || "line") + '"><li><i class="vk-lg-cur" aria-hidden="true"></i>' + esc(t("legend.current")) + '</li><li><i class="vk-lg-prev" aria-hidden="true"></i>' + esc(t("legend.previous")) + "</li></ul>";
  }
  function heatLegend() {
    return '<div class="vk-hl" aria-hidden="true"><span class="vk-hl-t">0</span>' + [0, 1, 2, 3, 4].map(function (l) { return '<i class="vk-h' + l + ' vk-hl-c"></i>'; }).join("") + '<span class="vk-hl-t">' + n(34) + "</span></div>";
  }

  /* ---------- outcomes + after-hours ---------- */
  var OUT_VIZ = { booked: "--viz-2", info: "--viz-7", spam: "--viz-8", transferred: "--viz-5" };
  function outcomes(o) {
    o = o || {}; var tot = sum(DATA.outcomes.map(function (x) { return x.v; })), vr = o.variant || "stack", h = "";
    var legend = '<ul class="vk-out-list">' + DATA.outcomes.map(function (x) {
      return '<li style="--c:rgb(var(' + OUT_VIZ[x.k] + '))"><span class="vk-sw vk-sw--' + x.k + '" aria-hidden="true"></span><span class="vk-out-k">' + esc(outLabel(x.k)) + '</span><span class="vk-out-v">' + n(x.v) + '</span><span class="vk-out-p">' + pct(x.v / tot) + "</span></li>";
    }).join("") + "</ul>";
    if (vr === "stack") h = '<div class="vk-stack" role="img" aria-label="' + esc(sumOut()) + '">' + DATA.outcomes.map(function (x) { return '<span style="flex:' + x.v + ';--c:rgb(var(' + OUT_VIZ[x.k] + '))"></span>'; }).join("") + "</div>" + legend;
    else if (vr === "bars") h = '<ul class="vk-out-bars" role="img" aria-label="' + esc(sumOut()) + '">' + DATA.outcomes.map(function (x) {
      return '<li style="--c:rgb(var(' + OUT_VIZ[x.k] + '));--w:' + (x.v / tot * 100).toFixed(1) + '%"><span class="vk-out-k">' + esc(outLabel(x.k)) + '</span><span class="vk-out-track"><span></span></span><span class="vk-out-v">' + n(x.v) + '</span><span class="vk-out-p">' + pct(x.v / tot) + "</span></li>";
    }).join("") + "</ul>";
    else if (vr === "blocks") h = '<ul class="vk-blocks" role="img" aria-label="' + esc(sumOut()) + '">' + DATA.outcomes.map(function (x) {
      return '<li style="flex:' + x.v + ';--c:rgb(var(' + OUT_VIZ[x.k] + '))"><span class="vk-blocks-p">' + pct(x.v / tot) + '</span><span class="vk-blocks-bar"></span><span class="vk-blocks-k">' + esc(outLabel(x.k)) + " · " + n(x.v) + "</span></li>";
    }).join("") + "</ul>";
    return '<div class="vk-fig" data-fig="outcomes"><div' + (S.tables.outcomes ? " hidden" : "") + ">" + h + "</div>" + (S.tables.outcomes ? '<div class="vk-alt">' + altHTML("outcomes") + "</div>" : "") +
      '<div class="vk-figcap"><span class="vk-sum">' + esc(t("outcomes.sub")) + "</span>" + tableToggle("outcomes") + "</div></div>";
  }
  function afterHours(o) {
    o = o || {}; var a = DATA.after, vr = o.variant || "bars", rows = [["before", a.before], ["with", a.after]], h = "";
    if (vr === "dots") h = rows.map(function (r) {
      var dots = ""; for (var i = 0; i < r[1]; i++) dots += '<i class="vk-dot vk-dot--' + r[0] + '"></i>';
      return '<div class="vk-ah-row"><div class="vk-ah-k">' + esc(t("after." + r[0])) + '</div><div class="vk-dots" aria-hidden="true">' + dots + '</div><div class="vk-ah-v">' + n(r[1]) + "</div></div>";
    }).join("");
    else if (vr === "plain") h = rows.map(function (r) { return '<div class="vk-ah-row vk-ah-row--' + r[0] + '"><div class="vk-ah-v">' + n(r[1]) + '</div><div class="vk-ah-k">' + esc(t("after." + r[0])) + "</div></div>"; }).join("");
    else h = rows.map(function (r) {
      return '<div class="vk-ah-row"><div class="vk-ah-k">' + esc(t("after." + r[0])) + '</div><div class="vk-ah-track" aria-hidden="true"><span class="vk-ah-fill vk-ah-fill--' + r[0] + '" style="--w:' + (r[1] / a.before * 100).toFixed(1) + '%"></span></div><div class="vk-ah-v">' + n(r[1]) + "</div></div>";
    }).join("");
    return '<div class="vk-fig" data-fig="after"><div class="vk-ah" role="img" aria-label="' + esc(sumAfter()) + '"' + (S.tables.after ? " hidden" : "") + ">" + h + "</div>" + (S.tables.after ? '<div class="vk-alt">' + altHTML("after") + "</div>" : "") +
      '<div class="vk-figcap"><span class="vk-sum">' + esc(t("after.unit")) + "</span>" + tableToggle("after") + "</div></div>";
  }

  /* ---------- chips, table, queue, briefing, system, banner ---------- */
  function chip(outcome, emergency) {
    var h = '<span class="vk-chip vk-chip--' + outcome + '">' + icon(OUT_ICON[outcome], 14) + esc(outLabel(outcome)) + "</span>";
    if (emergency) h += '<span class="vk-chip vk-chip--emergency">' + icon("alert", 14) + esc(t("emergency")) + "</span>";
    return h;
  }
  function sortVal(c, k) {
    if (k === "time") return c.h * 60 + c.m; if (k === "caller") return L(c.caller); if (k === "topic") return L(c.topic);
    if (k === "outcome") return outLabel(c.outcome); if (k === "duration") return c.dur; return c.value;
  }
  function sortedCalls() {
    var k = S.sort.key, d = S.sort.dir === "asc" ? 1 : -1;
    return DATA.calls.slice().sort(function (a, b) {
      var x = sortVal(a, k), y = sortVal(b, k);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      if (typeof x === "string") return x.localeCompare(y, loc()) * d;
      return (x < y ? -1 : x > y ? 1 : 0) * d;
    });
  }
  function valueText(c) { return c.value == null ? "\u2014" : money(c.value); }
  function callsTable(o) {
    o = o || {}; var cols = [["time", "col.time"], ["caller", "col.caller"], ["topic", "col.topic"], ["outcome", "col.outcome"], ["duration", "col.duration", 1], ["value", "col.value", 1]], rows = sortedCalls();
    var head = cols.map(function (c) {
      var on = S.sort.key === c[0], as = on ? (S.sort.dir === "asc" ? "ascending" : "descending") : "none";
      return '<th scope="col" aria-sort="' + as + '"' + (c[2] ? ' class="is-num"' : "") + '><button type="button" class="vk-th" data-act="sort" data-key="' + c[0] + '" data-fk="th:' + c[0] + '"><span>' + esc(t(c[1])) + "</span>" + icon(on ? (S.sort.dir === "asc" ? "chevron-up" : "chevron-down") : "sort", 14) + "</button></th>";
    }).join("");
    var body = rows.map(function (c) {
      return '<tr class="vk-tr' + (c.emergency ? " is-urgent" : "") + '" data-act="open-call" data-id="' + c.id + '"><td class="vk-td-time tnum">' + esc(clock(c.h, c.m)) + '</td><td class="vk-td-caller"><button type="button" class="vk-rowbtn" data-act="open-call" data-id="' + c.id + '" data-fk="call:' + c.id + '">' + esc(L(c.caller)) + '</button></td><td class="vk-td-topic">' + esc(L(c.topic)) + "</td><td>" + chip(c.outcome, c.emergency) + '</td><td class="is-num tnum">' + dur(c.dur) + '</td><td class="is-num tnum">' + valueText(c) + "</td></tr>";
    }).join("");
    var cards = rows.map(function (c) {
      return '<li><button type="button" class="vk-card-row' + (c.emergency ? " is-urgent" : "") + '" data-act="open-call" data-id="' + c.id + '" data-fk="callm:' + c.id + '"><span class="vk-cr-top"><span class="vk-cr-name">' + esc(L(c.caller)) + '</span><span class="vk-cr-time tnum">' + esc(clock(c.h, c.m)) + '</span></span><span class="vk-cr-topic">' + esc(L(c.topic)) + '</span><span class="vk-cr-meta">' + chip(c.outcome, c.emergency) + '<span class="tnum">' + dur(c.dur) + '</span><span class="tnum">' + valueText(c) + "</span></span></button></li>";
    }).join("");
    var opts = cols.map(function (c) { return '<option value="' + c[0] + '"' + (S.sort.key === c[0] ? " selected" : "") + ">" + esc(t(c[1])) + "</option>"; }).join("");
    return '<div class="vk-calls"><div class="vk-sortsel"><label for="vk-sortsel">' + esc(t("sortBy")) + '</label><select id="vk-sortsel" data-act="sortsel" data-fk="sortsel">' + opts + '</select><button type="button" class="vk-btn vk-btn--sq" data-act="sortdir" data-fk="sortdir" aria-label="' + esc(t(S.sort.dir === "asc" ? "asc" : "desc")) + '">' + icon(S.sort.dir === "asc" ? "chevron-up" : "chevron-down", 18) + '</button></div>' +
      '<div class="vk-table-wrap"><table class="vk-table"><caption class="vk-sr">' + esc(t("sec.recent")) + "</caption><thead><tr>" + head + '</tr></thead><tbody data-rows="1">' + body + "</tbody></table></div>" +
      '<ul class="vk-cards" data-rows="1">' + cards + "</ul></div>";
  }
  function ageText(min) { return t("age", { n: n(min) }); }
  function queueList(o) {
    o = o || {};
    return '<ul class="vk-queue">' + DATA.queue.map(function (q) {
      var em = q.kind === "emergency";
      return '<li><button type="button" class="vk-q vk-q--' + q.kind + (S.done[q.id] ? " is-done" : "") + '" data-act="open-queue-item" data-id="' + q.id + '" data-fk="q:' + q.id + '"><span class="vk-q-ic">' + icon(em ? "alert" : "phone", 20) + '</span><span class="vk-q-main"><span class="vk-q-title">' + (em ? '<span class="vk-q-tag">' + esc(t("emergency")) + "</span>" : "") + esc(L(q.title)) + '</span><span class="vk-q-body">' + esc(L(q.body)) + '</span></span><span class="vk-q-age tnum">' + esc(ageText(q.min)) + "</span></button></li>";
    }).join("") + "</ul>";
  }
  function cta(o) {
    if (S.mode === "new") return "";
    o = o || {};
    return '<button type="button" class="vk-cta" data-act="open-queue" data-fk="cta"><span>' + esc(t("openQueue")) + "</span>" + icon("arrow-right", 18, "vk-flip") + "</button>";
  }
  function briefing() { return L({ en: DATA.briefing.en, fa: DATA.briefing.fa }).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join(""); }
  function briefingText() { return DATA.briefing[S.lang].join(" "); }
  function sevChip() { return '<span class="vk-sev">' + icon("alert", 14) + esc(t("sev.attention")) + "</span>"; }
  function systemList() {
    var err = S.mode === "error";
    var h = '<ul class="vk-sys"><li><span class="vk-sys-k">' + orb("speaking", 24, { label: false }) + esc(t("sarahLive")) + '</span><span class="vk-sys-v">' + liveBadge() + "</span></li>";
    h += '<li><span class="vk-sys-k">' + icon("phone", 18) + esc(t("sys.phone")) + '</span><span class="vk-sys-v tnum" dir="ltr">' + esc(DATA.biz.phone) + "</span></li>";
    DATA.system.integrations.forEach(function (x) {
      h += '<li><span class="vk-sys-k">' + icon("link", 18) + esc(x.name) + '</span><span class="vk-sys-v ' + (err ? "is-warn" : "is-ok") + '">' + icon(err ? "alert" : "check", 14) + esc(err ? t("sys.unverified") : t("sys.synced", { time: clock(x.h, x.m) })) + "</span></li>";
    });
    return h + "</ul>";
  }
  function banner() {
    if (S.mode !== "error") return "";
    return '<div class="vk-banner" role="alert">' + icon("alert", 20, "vk-banner-ic") + '<div class="vk-banner-t"><strong>' + esc(t("banner.title")) + "</strong><span>" + esc(t("banner.detail")) + '</span></div><button type="button" class="vk-btn" data-act="retry" data-fk="retry">' + icon("refresh", 16) + "<span>" + esc(t("retry")) + "</span></button></div>";
  }
  function liveStrip(o) { if (!DATA.live) return "";
    var l = DATA.live;
    return '<div class="vk-livestrip">' + orb(l.orb, (o && o.size) || 40) + '<div class="vk-ls-t"><span class="vk-ls-k">' + liveBadge() + '<span class="vk-sr">' + esc(t("liveNow")) + '</span></span><span class="vk-ls-n">' + esc(L(l.caller)) + " · " + esc(L(l.topic)) + '</span></div><time class="vk-ls-time tnum" data-live-timer aria-hidden="true">' + dur(l.sec + Math.floor((Date.now() - t0) / 1000)) + "</time></div>";
  }
  function gettingStarted() {
    var done = DATA.steps.filter(function (s) { return s.done; }).length;
    return '<section class="vk-gs" aria-labelledby="vk-gs-t"><div class="vk-gs-head"><h2 id="vk-gs-t">' + esc(t("new.title")) + '</h2><span class="vk-gs-prog tnum">' + esc(t("new.progress", { a: n(done), b: n(DATA.steps.length) })) + '</span></div><ol class="vk-steps">' +
      DATA.steps.map(function (s) { return '<li class="' + (s.done ? "is-done" : "") + '"><span class="vk-step-m" aria-hidden="true">' + (s.done ? icon("check", 14) : "") + "</span><span>" + esc(t("new." + s.k)) + '</span><span class="vk-sr">' + (s.done ? "✓" : "") + "</span></li>"; }).join("") +
      '</ol><div class="vk-gs-next"><span>' + esc(t("new.next")) + '</span><button type="button" class="vk-cta" data-act="noop" data-fk="cta">' + esc(t("new.cta")) + icon("arrow-right", 18, "vk-flip") + "</button></div></section>";
  }
  function emptyNote(key, extra) { return '<p class="vk-empty">' + esc(t(key)) + (extra || "") + "</p>"; }
  function sk(h, w, cls) { return '<span class="vk-sk ' + (cls || "") + '" style="height:' + h + "px;" + (w ? "width:" + w + ";" : "") + '"></span>'; }
  function threadHTML(call) {
    var c = call === "live" ? DATA.live : DATA.calls.filter(function (x) { return x.id === call; })[0]; if (!c) return "";
    return '<ol class="vk-thread">' + c.transcript.map(function (m) {
      var s = m[0] === "sarah";
      return '<li class="vk-msg vk-msg--' + m[0] + '"><span class="vk-msg-who">' + (s ? orb("speaking", 24, { label: false }) : "") + esc(t(s ? "who.sarah" : "who.caller")) + '</span><span class="vk-msg-b">' + esc(S.lang === "fa" ? m[2] : m[1]) + "</span></li>";
    }).join("") + "</ol>";
  }
  function callById(id) { return DATA.calls.filter(function (c) { return c.id === id; })[0]; }
  function actionFor(callId) { return DATA.queue.filter(function (q) { return q.call === callId; })[0]; }
  function actionBtn(q) {
    var d = S.done[q.id];
    return '<button type="button" class="vk-btn vk-btn--tonal' + (d ? " is-done" : "") + '" data-act="ack" data-id="' + q.id + '" data-fk="ack:' + q.id + '"' + (d ? ' aria-disabled="true"' : "") + ">" + icon(d ? "check" : q.kind === "emergency" ? "wrench" : "phone", 16) + "<span>" + esc(L(d ? q.done : q.action)) + "</span></button>";
  }
  function callDetail(id, o) {
    var c = callById(id), q = actionFor(id); if (!c) return "";
    return '<div class="vk-detail"><div class="vk-detail-meta"><span class="tnum">' + esc(clock(c.h, c.m)) + '</span><span class="tnum">' + dur(c.dur) + '</span><span class="tnum">' + valueText(c) + "</span></div><div class=\"vk-detail-chips\">" + chip(c.outcome, c.emergency) + "</div>" +
      '<h3 class="vk-subh">' + esc(t("drawer.summary")) + "</h3><p>" + esc(L(c.summary)) + '</p><h3 class="vk-subh">' + esc(t("drawer.transcript")) + "</h3>" + threadHTML(id) + (q ? '<div class="vk-detail-actions">' + actionBtn(q) + "</div>" : "") + "</div>";
  }

  /* ---------- drawer / bottom sheet ---------- */
  function drawerBody() {
    var d = S.drawer; if (!d) return { title: "", html: "" };
    if (d.kind === "queue") {
      var items = d.id ? DATA.queue.filter(function (q) { return q.id === d.id; }) : DATA.queue;
      return { title: t("sec.attention"), html: '<p class="vk-drawer-sub">' + esc(waiting()) + "</p>" + items.map(function (q) {
        var em = q.kind === "emergency";
        return '<article class="vk-qd vk-qd--' + q.kind + '"><div class="vk-qd-top">' + (em ? '<span class="vk-q-tag">' + icon("alert", 14) + esc(t("emergency")) + "</span>" : '<span class="vk-q-tag vk-q-tag--cb">' + icon("phone", 14) + esc(t("sec.attention")) + "</span>") + '<span class="vk-q-age tnum">' + esc(ageText(q.min)) + '</span></div><h3 class="vk-qd-title">' + esc(L(q.title)) + "</h3><p>" + esc(L(q.body)) + '</p><div class="vk-qd-actions">' + actionBtn(q) + '<button type="button" class="vk-link" data-act="open-call" data-id="' + q.call + '" data-fk="drawer-call:' + q.call + '"><span>' + esc(t("drawer.call")) + "</span>" + icon("arrow-right", 16, "vk-flip") + "</button></div></article>";
      }).join("") };
    }
    var c = callById(d.id); if (!c) return { title: "", html: "" };
    return { title: L(c.caller), sub: L(c.topic), html: callDetail(d.id) };
  }
  function renderDrawer() {
    var root = $("#vk-drawer"), b = drawerBody(); if (!root) return;
    $(".vk-panel", root).innerHTML = '<header class="vk-panel-head"><button type="button" class="vk-back" data-act="close" data-fk="back">' + icon("arrow-left", 18, "vk-flip") + "<span>" + esc(t("drawer.back")) + '</span></button></header><div class="vk-panel-body"><h2 id="vk-dt" class="vk-panel-title">' + esc(b.title) + "</h2>" + (b.sub ? '<p class="vk-panel-sub">' + esc(b.sub) + "</p>" : "") + b.html + "</div>";
  }
  function openDrawer(kind, id) {
    var trigger = document.activeElement, fk = trigger && trigger.getAttribute && trigger.getAttribute("data-fk");
    if (!S.drawer) lastFocusKey = fk || (kind === "call" ? "call:" + id : id ? "q:" + id : "cta");
    S.drawer = { kind: kind, id: id || null };
    var root = $("#vk-drawer"), panel = $(".vk-panel", root);
    renderDrawer();
    root.setAttribute("data-open", "true"); root.setAttribute("aria-hidden", "false");
    ["#app", "#vk-bar"].forEach(function (s) { var e = $(s); if (e) e.setAttribute("inert", ""); });
    void panel.offsetWidth; var back = $(".vk-back", panel); if (back) back.focus();
  }
  function closeDrawer() {
    if (!S.drawer) return; S.drawer = null;
    var root = $("#vk-drawer"); root.setAttribute("data-open", "false"); root.setAttribute("aria-hidden", "true");
    ["#app", "#vk-bar"].forEach(function (s) { var e = $(s); if (e) e.removeAttribute("inert"); });
    refocus(lastFocusKey);
  }
  function refocus(key) {
    if (!key) return; var e = host.querySelector('[data-fk="' + key.replace(/"/g, '\\"') + '"]'); if (e) e.focus();
  }
  var toastTimer;
  function toast(msg) {
    var e = $("#vk-toast"); e.textContent = msg; e.classList.add("is-on"); clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { e.classList.remove("is-on"); }, 2600);
  }

  /* ---------- preview toolbar ---------- */
  function themeNow() {
    if (S.theme) return S.theme;
    var a = host.getAttribute("data-theme"); if (a) return a;
    return S.darkFirst ? "dark" : (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function barHTML() {
    var modes = ["new", "active", "error", "loading"], dk = themeNow() === "dark";
    return '<div class="vk-bar-in vk-gutter"><span class="vk-bar-label">' + esc(t("preview")) + " · " + esc(CFG.name) + '</span><div class="vk-seg" role="group" aria-label="' + esc(t("bar.state")) + '">' +
      modes.map(function (m) { return '<button type="button" data-act="mode" data-v="' + m + '" data-fk="bar:' + m + '" aria-pressed="' + (S.mode === m) + '">' + esc(t("mode." + m)) + "</button>"; }).join("") +
      '</div><div class="vk-bar-end"><button type="button" class="vk-bar-btn" data-act="theme" data-fk="bar:theme">' + icon(dk ? "sun" : "moon", 16) + "<span>" + esc(t(dk ? "theme.toLight" : "theme.toDark")) + '</span></button><button type="button" class="vk-bar-btn" data-act="lang" data-fk="bar:lang" lang="' + (S.lang === "fa" ? "en" : "fa") + '">' + icon("globe", 16) + "<span>" + esc(t("lang.other")) + "</span></button></div></div>";
  }

  /* ---------- render loop ---------- */
  function render() {
    var de = host; de.lang = S.lang; de.dir = S.lang === "fa" ? "rtl" : "ltr";
    var active = document.activeElement, key = active && active.getAttribute && active.getAttribute("data-fk");
    REG = {};
    var app = $("#app");
    app.setAttribute("aria-busy", S.mode === "loading" ? "true" : "false");
    var html = S.mode === "loading" ? CFG.skeleton() + '<p class="vk-sr" role="status">' + esc(t("loading")) + "</p>" : S.mode === "new" ? CFG.newView() : CFG.view();
    app.innerHTML = html;
    
    fitPlots();
    if (S.drawer) renderDrawer();
    if (CFG.after) CFG.after();
    if (key && !S.drawer) refocus(key);
  }
  function setMode(m) { S.mode = m; render(); }
  function retry() { return ext.retry();
    S.mode = "loading"; render();
    setTimeout(function () { if (S.mode === "loading") { S.mode = "active"; render(); refocus("cta"); } }, 650);
  }
  function onAct(act, el) {
    if (CFG.onAct && CFG.onAct(act, el, api)) return;
    var id = el.getAttribute("data-id");
    switch (act) {
      case "mode": setMode(el.getAttribute("data-v")); break;
      case "theme": S.theme = themeNow() === "dark" ? "light" : "dark"; host.setAttribute("data-theme", S.theme); render(); break;
      case "lang": S.lang = S.lang === "fa" ? "en" : "fa"; render(); break;
      case "sort": var k = el.getAttribute("data-key"); if (S.sort.key === k) S.sort.dir = S.sort.dir === "asc" ? "desc" : "asc"; else { S.sort.key = k; S.sort.dir = (k === "caller" || k === "topic" || k === "outcome") ? "asc" : "desc"; } render(); break;
      case "sortdir": S.sort.dir = S.sort.dir === "asc" ? "desc" : "asc"; render(); break;
      case "toggle-table": S.tables[id] = !S.tables[id]; render(); break;
      case "open-queue": openDrawer("queue"); break;
      case "open-queue-item": openDrawer("queue", id); break;
      case "open-call": if (CFG.onOpenCall && CFG.onOpenCall(id, api)) break; openDrawer("call", id); break;
      case "close": closeDrawer(); break;
      case "retry": retry(); break;
      case "ack": if (!S.done[id]) { S.done[id] = true; ext.review(id); toast(t("marked")); } if (S.drawer) renderDrawer(); render(); refocus("ack:" + id); break;
      case "noop": ext.go(); break;
    }
  }
  function bind() {
    listen("click", function (e) {
      var el = e.target.closest("[data-act]"); if (!el) return;
      if (el.tagName === "TR" && e.target.closest("button")) return;
      if (el.tagName === "SELECT") return;
      onAct(el.getAttribute("data-act"), el);
    });
    listen("change", function (e) {
      var el = e.target.closest("[data-act=sortsel]"); if (!el) return;
      S.sort.key = el.value; S.sort.dir = (el.value === "caller" || el.value === "topic" || el.value === "outcome") ? "asc" : "desc"; render(); refocus("sortsel");
    });
    listen("keydown", function (e) {
      if (e.key === "Escape" && S.drawer) { e.preventDefault(); closeDrawer(); return; }
      if (e.key === "Tab" && S.drawer) {
        var f = $$("button,[href],select,input,[tabindex]:not([tabindex='-1'])", $(".vk-panel")).filter(function (x) { return !x.disabled; });
        if (!f.length) return; var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        return;
      }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") && e.target.closest("[data-rows]")) {
        var list = $$(".vk-table-wrap:not([hidden]) .vk-rowbtn, .vk-cards .vk-card-row", e.target.closest(".vk-calls")).filter(function (x) { return x.offsetParent !== null; });
        var i = list.indexOf(document.activeElement); if (i < 0) return; e.preventDefault();
        var j = e.key === "ArrowDown" ? Math.min(list.length - 1, i + 1) : e.key === "ArrowUp" ? Math.max(0, i - 1) : e.key === "Home" ? 0 : list.length - 1; list[j].focus();
      }
      if (CFG.onKey) CFG.onKey(e, api);
    });
    var rz; window.addEventListener("resize", ac.r = function () { cancelAnimationFrame(rz); rz = requestAnimationFrame(fitPlots); });
    ac.t = setInterval(function () {
      var tm = $$("[data-live-timer]"); if (!tm.length) return;
      var s = DATA.live.sec + Math.floor((Date.now() - t0) / 1000); tm.forEach(function (x) { x.textContent = dur(s); });
    }, 1000);
  }
  var api = { DATA: DATA, S: S, t: t, L: L, n: n, pct: pct, money: money, esc: esc, icon: icon, orb: orb, liveBadge: liveBadge, spark: spark, kpis: kpis, emptyKpis: emptyKpis,
    volumeFigure: volumeFigure, heatFigure: heatFigure, volLegend: volLegend, heatLegend: heatLegend, outcomes: outcomes, afterHours: afterHours, chip: chip, callsTable: callsTable,
    queueList: queueList, cta: cta, briefing: briefing, briefingText: briefingText, sevChip: sevChip, systemList: systemList, banner: banner, liveStrip: liveStrip, gettingStarted: gettingStarted,
    emptyNote: emptyNote, sk: sk, threadHTML: threadHTML, callDetail: callDetail, callById: callById, actionFor: actionFor, actionBtn: actionBtn, waiting: waiting, dateline: dateline, clock: clock, dur: dur,
    ageText: ageText, openDrawer: openDrawer, closeDrawer: closeDrawer, render: render, vols: vols, tableToggle: tableToggle, valueText: valueText, dayNames: dayNames, fmtDate: fmtDate, dayDate: dayDate, sum: sum, heatPeak: heatPeak,
    sortedCalls: sortedCalls, OUT_VIZ: OUT_VIZ, themeNow: themeNow, toast: toast, refocus: refocus, fitPlots: fitPlots };
  api.mount = function (cfg) {
    CFG = cfg; S.darkFirst = !!cfg.darkFirst;
    var a = host.getAttribute("data-theme"); if (a) S.theme = a;
    if (/^fa/i.test(host.lang || "")) S.lang = "fa";
    bind(); render();
  };
  VK_ = api;
})();



/* ===== style: 5 · Conversation First ===== */
(function () {
  var V = VK_, t = V.t, esc = V.esc, S = V.S, d = V.DATA;
  S.selected = "c1";
  var wide = function () { return window.matchMedia("(min-width:900px)").matches; };

  function top() {
    return '<div class="cv-top"><div class="cv-id">' + V.orb("speaking", 40) + "<div><h1>" + esc(d.biz.name) + "</h1><p>" + esc(V.dateline()) + " · " + V.liveBadge() + "</p></div></div>" + V.cta() + "</div>";
  }
  function strip(empty) {
    var ks = empty ? V.emptyKpis() : V.kpis();
    return '<div class="cv-strip" role="list">' + ks.map(function (k) {
      var det = k.delta ? esc(k.delta) + " " + esc(k.deltaText) : k.sub ? esc(k.sub) : "";
      return '<div class="cv-st' + (k.urgent && !empty ? " is-urgent" : "") + '" role="listitem"><span class="cv-st-l">' + esc(k.label) + '</span><span class="cv-st-v">' + k.value + "</span>" + (k.spark ? V.spark(k.spark, 64, 24) : "") + '<span class="cv-st-d">' + det + "</span></div>";
    }).join("") + "</div>";
  }
  function row(c, kind) {
    var cur = S.selected === c.id, q = V.actionFor(c.id), open = q && !S.done[q.id];
    return '<button type="button" class="cv-row' + (c.emergency ? " is-urgent" : "") + (open ? " is-open" : "") + '" data-act="open-call" data-id="' + c.id + '" data-fk="cv:' + c.id + '"' + (cur && wide() ? ' aria-current="true"' : "") + '><span class="cv-dot" aria-hidden="true"></span><span class="cv-name">' + esc(V.L(c.caller)) + '</span><span class="cv-time">' + esc(V.clock(c.h, c.m)) + '</span><span class="cv-snip">' + esc(V.L(c.topic)) + '</span><span class="cv-meta">' + V.chip(c.outcome, c.emergency) + "</span></button>";
  }
  function liveRow() { if (!VK_.DATA.live) return "";
    var l = d.live, cur = S.selected === "live";
    return '<button type="button" class="cv-row is-live cv-lv" data-act="open-call" data-id="live" data-fk="cv:live"' + (cur && wide() ? ' aria-current="true"' : "") + '><span class="cv-dot" aria-hidden="true"></span><span class="cv-name">' + esc(V.L(l.caller)) + '</span><span class="cv-time" data-live-timer>' + V.dur(l.sec) + '</span><span class="cv-snip">' + esc(V.L(l.topic)) + '</span><span class="cv-meta cv-live-mini">' + V.orb(l.orb, 24, { label: false }) + V.liveBadge() + "</span></button>";
  }
  function list() {
    var calls = V.sortedCalls().sort(function (a, b) { return (b.h * 60 + b.m) - (a.h * 60 + a.m); });
    var urgent = calls.filter(function (c) { var q = V.actionFor(c.id); return q && !S.done[q.id]; }), rest = calls.filter(function (c) { return urgent.indexOf(c) < 0; });
    return '<section class="cv-list" aria-labelledby="cv-lt"><h2 class="cv-lh" id="cv-lt">' + esc(t("sec.recent")) + '</h2><div class="cv-rows" data-cvlist>' + liveRow() +
      (urgent.length ? '<h3 class="cv-lh">' + esc(t("sec.attention")) + "</h3>" + urgent.map(row).join("") : "") + '<h3 class="cv-lh">' + esc(t("recent.count", { a: V.n(calls.length), b: V.n(d.kpi.answered.value) })) + "</h3>" + rest.map(row).join("") + "</div></section>";
  }
  function detail() {
    var id = S.selected, live = id === "live", c = live ? d.live : V.callById(id); if (!c) return "";
    var q = live ? null : V.actionFor(id), title = V.L(c.caller);
    var meta = live ? '<span class="tnum" data-live-timer>' + V.dur(c.sec) + "</span>" : '<span class="tnum">' + esc(V.clock(c.h, c.m)) + '</span><span class="tnum">' + V.dur(c.dur) + '</span><span class="tnum">' + esc(V.valueText(c)) + "</span>";
    return '<section class="cv-detail" aria-labelledby="cv-dt"><header class="cv-dh"><div><h2 id="cv-dt">' + esc(title) + "</h2><p>" + esc(V.L(c.topic)) + '</p></div><div><div class="cv-dm">' + meta + '</div><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">' + (live ? V.liveBadge() : V.chip(c.outcome, c.emergency)) + '</div></div></header><div class="cv-dbody">' +
      (live ? "" : '<p class="cv-sum">' + esc(V.L(c.summary)) + "</p>") + V.threadHTML(id) + '</div><footer class="cv-act">' +
      (q ? V.actionBtn(q) : live ? '<span class="cv-note">' + esc(t("liveNow")) + "</span>" : '<span class="cv-note">' + esc(t("empty.queue")) + "</span>") + "</footer></section>";
  }
  function card(id, title, body, cls) { return '<section class="cv-c ' + (cls || "") + '" aria-labelledby="' + id + '"><h2 id="' + id + '">' + esc(title) + "</h2>" + body + "</section>"; }
  function secondary() {
    return '<div class="cv-sec">' +
      card("cv-v", t("sec.volume"), V.volLegend("line") + V.volumeFigure({ variant: "line", h: 220, grid: true }), "cv-s7") +
      card("cv-h", t("sec.heat"), V.heatFigure({ shape: "rect", cellH: 20, gap: 3, radius: 4 }) + V.heatLegend(), "cv-s5") +
      card("cv-o", t("sec.outcomes"), V.outcomes({ variant: "stack" }), "cv-s4") +
      card("cv-a", t("sec.after"), V.afterHours({ variant: "bars" }), "cv-s4") +
      card("cv-b", t("sec.briefing"), V.sevChip() + '<div class="cv-brief">' + V.briefing() + '</div><h3 class="cv-sech">' + esc(t("sec.system")) + "</h3>" + V.systemList(), "cv-s4") +
      card("cv-t", t("sec.recent"), V.callsTable(), "cv-s12") + "</div>";
  }
  function view() {
    return '<div class="cv vk-gutter">' + top() + V.banner() + strip(false) + '<div class="cv-main">' + list() + detail() + "</div>" + secondary() + "</div>";
  }
  function newView() {
    return '<div class="cv vk-gutter">' + top() + V.gettingStarted() + strip(true) + '<div class="cv-main"><section class="cv-list"><h2 class="cv-lh">' + esc(t("sec.recent")) + '</h2><div class="cv-empty">' + V.emptyNote("empty.table") + '</div></section><section class="cv-detail"><div class="cv-empty">' + V.emptyNote("empty.leak") + "</div></section></div></div>";
  }
  function skeleton() {
    var s = V.sk, rows = "";
    for (var i = 0; i < 7; i++) rows += '<div style="padding:12px 16px;border-top:1px solid rgb(var(--border-default));display:grid;gap:8px">' + s(18, "60%") + s(16, "85%") + "</div>";
    return '<div class="cv vk-gutter" aria-hidden="true"><div class="cv-top">' + s(40, "300px") + s(48, "170px") + "</div>" + s(66, "100%") + '<div class="cv-main"><div class="cv-list" style="min-height:560px">' + rows + '</div><div class="cv-detail" style="padding:24px;gap:16px;display:grid;align-content:start">' + s(40, "40%") + s(60, "62%") + s(60, "52%") + s(60, "68%") + "</div></div></div>";
  }
  function onOpenCall(id, api) {
    if (!wide()) return false;
    S.selected = id; V.render(); V.refocus("cv:" + id); return true;
  }
  function onKey(e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var rows = host.querySelector("[data-cvlist]"); if (!rows || !rows.contains(document.activeElement)) return;
    var all = Array.prototype.slice.call(rows.querySelectorAll(".cv-row")), i = all.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))].focus();
  }
  V.mount({ name: "5 · Conversation First", darkFirst: false, view: view, newView: newView, skeleton: skeleton, onOpenCall: onOpenCall, onKey: onKey });
})();


  VK_.S.lang = ext.lang; VK_.S.mode = ext.data.state; VK_.render();
  return { update: d => { Object.assign(VK_.DATA, d); VK_.S.mode = d.state; VK_.render(); },
    destroy: () => { ac.abort(); clearInterval(ac.t); window.removeEventListener('resize', ac.r); host.innerHTML = ''; } };
}
