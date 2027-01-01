/* eslint-disable */
// Generated 1:1 from Vireek_command_center.html (markup, charts, interactions). Sample data removed.
export function mountCommandCenter(host, portal, api) {
  const ac = new AbortController();
  const listen = (type, fn, opt) => document.addEventListener(type, fn, { capture: opt === true, signal: ac.signal });

/* ───────── Vireek shared module: i18n, formatting, data, UI primitives ───────── */
const V = (() => {
  const $ = (s, r) => r ? r.querySelector(s) : host.querySelector(s) || portal.querySelector(s);
  const $$ = (s, r) => [...(r || host).querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = host;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Icons (lucide-style, inline) ── */
  const P = {
    right: '<path d="M5 12h14M12 5l7 7-7 7"/>', left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    chevR: '<path d="m9 18 6-6-6-6"/>', chevD: '<path d="m6 9 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    warn: '<path d="m10.3 3.9-8.5 14.7A2 2 0 0 0 3.5 21.6h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<path d="m5 12 5 5L20 7"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    retry: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>', down: '<path d="M12 5v14M19 12l-7 7-7-7"/>', flat: '<path d="M5 12h14"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cmd: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z"/>',
    play: '<path d="m6 4 14 8-14 8z"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const icon = (n, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

  /* ── State ── */
  const S = { state: 'active', lang: 'en', theme: 'auto', digits: 'latn', density: 'comfortable', view: 'overview' };
  let renderFn = () => {};
  const setRender = fn => { renderFn = fn; };
  function applyEnv() {
    root.lang = S.lang; root.dir = S.lang === 'fa' ? 'rtl' : 'ltr';
    if (S.theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', S.theme);
    root.setAttribute('data-density', S.density);
  }
  function set(patch, opts = {}) {
    if (patch.lang && patch.lang !== S.lang && !('digits' in patch)) patch.digits = patch.lang === 'fa' ? 'arabext' : 'latn';
    Object.assign(S, patch); applyEnv(); nfCache = {};
    if (!opts.quiet) renderFn();
  }

  /* ── i18n ── */
  const dict = { en: {}, fa: {} };
  const extend = o => { for (const l of ['en', 'fa']) Object.assign(dict[l], o[l] || {}); };
  const t = (k, vars) => {
    let s = dict[S.lang][k] ?? dict.en[k] ?? k;
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, v) => (vars[v] ?? ''));
    return s;
  };
  const L = o => (o && (o[S.lang] ?? o.en)) ?? '';

  /* ── Formatting ── */
  let nfCache = {};
  const loc = () => (S.lang === 'fa' ? 'fa-IR-u-ca-gregory' : 'en-US-u') + '-nu-' + S.digits;
  const nf = (o = {}) => nfCache[JSON.stringify(o)] ||= new Intl.NumberFormat(loc(), o);
  const n = (v, o) => nf(o).format(v);
  const money = v => nf({ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
  const pct = (v, d = 1) => nf({ style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v / 100);
  const dg = str => String(str).replace(/\d/g, c => n(+c, { useGrouping: false }));
  const utc = (y, m, d, h = 0, mi = 0) => new Date(Date.UTC(y, m - 1, d, h, mi));
  const dfmt = (date, o) => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', ...o }).format(date);
  const dateShort = d => dfmt(d, { month: 'short', day: 'numeric' });
  const dateLong = d => dfmt(d, { weekday: 'long', month: 'long', day: 'numeric' });
  const wd = d => dfmt(d, { weekday: 'short' });
  const clock = (h, m = 0) => dfmt(utc(2026, 1, 1, h, m), { hour: 'numeric', minute: m ? '2-digit' : undefined });
  const dur = s => dg(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '');

  /* ── Delta: sign + direction icon + text, never colour alone ── */
  function delta(cur, prev, { unit = 'pct', goodUp = true, textKey = 'vsPrior' } = {}) {
    const d = unit === 'pts' ? cur - prev : prev ? ((cur - prev) / prev) * 100 : 0;
    const dirn = Math.abs(d) < 0.05 ? 'flat' : d > 0 ? 'up' : 'down';
    const good = dirn === 'flat' ? '' : (dirn === 'up') === goodUp ? 'delta--up' : 'delta--down';
    const val = unit === 'pts' ? n(Math.abs(d), { maximumFractionDigits: 1 }) + ' ' + t('pts') : n(Math.abs(d), { maximumFractionDigits: 0 }) + '%';
    return `<span class="delta ${good}">${icon(dirn === 'flat' ? 'flat' : dirn)}<bdi dir="ltr">${sign(dirn === 'flat' ? 0 : d)}${val}</bdi><span class="t-muted">${esc(t(textKey))}</span></span>`;
  }

  /* ── Orb: Sarah's voice wave; silhouette differs per state ── */
  const HEIGHTS = {
    idle: [.25, .4, .5, .4, .25], listening: [.8, .45, .2, .45, .8], thinking: [.2, .35, .5, .65, .8],
    speaking: [.4, .7, 1, .7, .4], handoff: [.8, .65, .5, .35, .2], emergency: [.85, .85, .85, .85, .85], offline: [.1, .1, .1, .1, .1],
  };
  function orb(state = 'idle', size = 40) {
    const small = size <= 24, hs = HEIGHTS[state], idx = small ? [0, 2, 4] : [0, 1, 2, 3, 4];
    const bw = 4, gap = 3.5, total = idx.length * bw + (idx.length - 1) * gap, x0 = 24 - total / 2;
    const bars = idx.map((k, j) => {
      const h = Math.max(3, hs[k] * 26);
      return `<rect class="bar${k === 2 ? ' bar--core' : ''}" x="${x0 + j * (bw + gap)}" y="${24 - h / 2}" width="${bw}" height="${h}" rx="2"/>`;
    }).join('');
    const slash = state === 'offline' ? '<line class="slash" x1="14" y1="34" x2="34" y2="14"/>' : '';
    return `<svg class="orb orb--${state}${small ? ' orb--sm' : ''}" width="${size}" height="${size}" viewBox="0 0 48 48" role="img" aria-label="${esc(t('orb_' + state))}"><circle class="disc" cx="24" cy="24" r="22"/>${bars}${slash}</svg>`;
  }

  /* ── Tooltip / toast / live region ── */
  const tipEl = () => $('#tip');
  const tip = {
    at(html, cx, cy) {
      const el = tipEl(); el.innerHTML = html; el.classList.add('is-on');
      const r = el.getBoundingClientRect();
      let x = cx - r.width / 2, y = cy - r.height - 12;
      if (y < 8) y = cy + 16;
      x = Math.max(8, Math.min(x, innerWidth - r.width - 8));
      el.style.left = x + 'px'; el.style.top = y + 'px';
    },
    hide() { tipEl()?.classList.remove('is-on'); },
  };
  const say = msg => { const l = $('#live'); if (l) { l.textContent = ''; setTimeout(() => (l.textContent = msg), 30); } };
  function toast(msg, { undo } = {}) {
    const box = $('#toasts'), el = document.createElement('div');
    el.className = 'toast'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${esc(t('undo'))}</button>` : ''}`;
    box.appendChild(el); say(msg);
    const kill = () => el.remove(); const timer = setTimeout(kill, 5000);
    el.querySelector('button')?.addEventListener('click', () => { clearTimeout(timer); kill(); undo(); });
  }

  /* ── Panel: side drawer on desktop, bottom sheet on mobile ── */
  let openPanel = null;
  function panel({ title, body, foot = '', trigger }) {
    closePanel(true);
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const p = document.createElement('div'); p.className = 'panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true');
    const tid = 'pt' + Math.random().toString(36).slice(2, 7); p.setAttribute('aria-labelledby', tid);
    p.innerHTML = `<div class="panel__grab"></div><div class="panel__head"><button class="back" type="button" data-close>${icon('left', 'mirror')}${esc(t('back'))}</button><h2 class="t-title" id="${tid}" style="flex:1;text-align:center;font-size:16px">${esc(title)}</h2><span style="inline-size:72px"></span></div><div class="panel__body">${body}</div>${foot ? `<div class="panel__foot">${foot}</div>` : ''}`;
    portal.append(scrim, p); host.inert = true;
    requestAnimationFrame(() => scrim.classList.add('is-on'));
    if (!reduced()) {
      const to = p.getBoundingClientRect(), mobile = innerWidth <= 640;
      p.animate([{ opacity: 0, transform: mobile ? 'translateY(40px)' : `translateX(${S.lang === 'fa' ? -32 : 32}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.16,1,0.3,1)' });
      if (trigger) {  // shared-element ghost: card rect grows into the panel rect
        const from = trigger.getBoundingClientRect(), g = document.createElement('div');
        Object.assign(g.style, { position: 'fixed', zIndex: 62, left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', background: 'rgb(var(--bg-secondary))', border: '1px solid rgb(var(--border-default))', borderRadius: '12px', transformOrigin: '0 0', pointerEvents: 'none' });
        portal.appendChild(g);
        g.animate([{ transform: 'none', opacity: .9 }, { transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width},${to.height / from.height})`, opacity: 0 }], { duration: 280, easing: 'cubic-bezier(0.16,1,0.3,1)' }).onfinish = () => g.remove();
      }
    }
    const focusables = () => $$('button,[href],input,[tabindex]:not([tabindex="-1"])', p).filter(e => !e.disabled);
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); closePanel(); }
      if (e.key === 'Tab') { const f = focusables(); if (!f.length) return; const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    };
    p.addEventListener('keydown', onKey);
    scrim.addEventListener('click', () => closePanel());
    p.addEventListener('click', e => { if (e.target.closest('[data-close]')) closePanel(); });
    (focusables().find(b => !b.matches('[data-close]')) || focusables()[0])?.focus();
    openPanel = { p, scrim, trigger, fk: trigger?.dataset.fk };
    return p;
  }
  function closePanel(silent) {
    if (!openPanel) return; const { p, scrim, trigger, fk } = openPanel; openPanel = null;
    scrim.classList.remove('is-on'); host.inert = false;
    const done = () => { p.remove(); scrim.remove(); };
    if (silent || reduced()) done(); else { p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }).onfinish = done; }
    const back = (trigger && trigger.isConnected && trigger) || (fk && $(`[data-fk="${fk}"]`));
    if (!silent) back?.focus();
  }

  /* ── Demo harness: state, theme, language, digits, density ── */
  function demoBar(host, { onView } = {}) {
    const seg = (name, opts) => `<div class="seg" role="group" aria-label="${esc(t('d_' + name))}">${opts.map(([v, l]) => `<button type="button" data-set="${name}" data-v="${v}" aria-pressed="${S[name] === v}">${esc(l)}</button>`).join('')}</div>`;
    const sum = `${t('s_' + S.state)} · ${S.lang === 'fa' ? 'FA' : 'EN'} · ${t('th_' + S.theme)}`;
    const wasOpen = host.querySelector('details')?.open ?? innerWidth > 640;
    host.innerHTML = `<details class="demo"${wasOpen ? ' open' : ''}><summary><span>${esc(t('d_preview'))}</span><span class="t-muted" style="font-weight:500">${esc(sum)}</span></summary><div class="demo__body">
      <div class="demo__group"><span>${esc(t('d_state'))}</span>${seg('state', [['new', t('s_new')], ['active', t('s_active')], ['error', t('s_error')], ['loading', t('s_loading')]])}</div>
      <div class="demo__group"><span>${esc(t('d_theme'))}</span>${seg('theme', [['light', t('th_light')], ['dark', t('th_dark')], ['auto', t('th_auto')]])}</div>
      <div class="demo__group"><span>${esc(t('d_lang'))}</span>${seg('lang', [['en', 'EN'], ['fa', 'FA']])}</div>
      <div class="demo__group"><span>${esc(t('d_digits'))}</span>${seg('digits', [['latn', '123'], ['arabext', '۱۲۳']])}</div></div></details>`;
  }
  function bindDemo(host) {
    host.addEventListener('click', e => {
      const b = e.target.closest('[data-set]'); if (!b) return;
      const k = b.dataset.set, v = b.dataset.v; set({ [k]: v });
      if (k === 'state') say(t('s_' + v));
      $(`[data-set="${k}"][data-v="${v}"]`, host)?.focus();
    });
  }

  /* ── Banner (single merged error) & skeleton helpers ── */
  const banner = () => `<div class="banner" role="status"><div class="banner__row">${icon('warn')}<p class="banner__text">${esc(t('err_title'))}</p><button class="btn btn--secondary" type="button" data-action="retry">${icon('retry')}${esc(t('retry'))}</button></div>
    <details><summary>${esc(t('err_details'))}</summary><ul><li><b>${esc(t('err_src1'))}</b><span>${esc(t('err_src1d'))}</span></li><li><b>${esc(t('err_src2'))}</b><span>${esc(t('err_src2d'))}</span></li><li><span>${esc(t('err_note'))}</span></li></ul></details></div>`;
  const sk = (h, w = '100%', r = 6) => `<div class="sk" style="block-size:${h}px;inline-size:${w};border-radius:${r}px" aria-hidden="true"></div>`;

  /* ── Delegated actions ── */
  const actions = {};
  const on = (name, fn) => { actions[name] = fn; };
  listen('click', e => {
    const a = e.target.closest('[data-action]'); if (!a || a.disabled) return;
    const fn = actions[a.dataset.action]; if (fn) { fn(a, e); }
  });
  listen('pointerover', e => {
    const el = e.target.closest('[data-tip]'); if (!el) return;
    const r = el.getBoundingClientRect(); const x = el.matches('.defn') ? r.left + r.width / 2 : e.clientX, y = el.matches('.defn') ? r.top : e.clientY;
    tip.at(el.dataset.tip, x, y);
  });
  listen('pointermove', e => { const el = e.target.closest('[data-tip]:not(.defn)'); if (el) tip.at(el.dataset.tip, e.clientX, e.clientY); });
  listen('pointerout', e => { if (e.target.closest('[data-tip]')) tip.hide(); });
  listen('focusin', e => { const d = e.target.closest('.defn'); if (d) { const r = d.getBoundingClientRect(); tip.at(d.dataset.tip, r.left + r.width / 2, r.top); } });
  listen('focusout', e => { if (e.target.closest('.defn')) tip.hide(); });
  listen('click', e => { const d = e.target.closest('.defn'); if (d) { const r = d.getBoundingClientRect(); tip.at(d.dataset.tip, r.left + r.width / 2, r.top); setTimeout(tip.hide, 3200); } });
  const defn = key => `<button class="defn" type="button" aria-label="${esc(t(key))}" data-tip="${esc(t(key))}">${icon('info')}</button>`;

  return { $, $$, esc, icon, S, set, setRender, applyEnv, extend, t, L, n, money, pct, dg, utc, dateShort, dateLong, wd, clock, dur, sign, delta, orb, tip, say, toast, panel, closePanel, demoBar, bindDemo, banner, sk, on, defn, reduced, dict };
})();

V.data = api.data;

/* ───────── Shared strings (en / fa). Persian font in the real project is unknown: Vazirmatn is a stand-in. ───────── */
V.extend({
  en: {
    brand: 'Vireek', biz: 'Rivera Plumbing & Heating', overview: 'Overview', marketing: 'Marketing', invoicing: 'Invoicing', calls: 'Calls', jobs: 'Jobs',
    back: 'Back', retry: 'Retry', checking: 'Checking', undo: 'Undo', close: 'Close', showTable: 'Show table', hideTable: 'Hide table', pts: 'pts', vsPrior: 'vs prior 30 days', vsPrior7: 'vs prior week',
    d_preview: 'Preview controls', d_state: 'State', d_theme: 'Theme', d_lang: 'Language', d_digits: 'Digits', d_density: 'Density',
    s_new: 'New', s_active: 'Active', s_error: 'Error', s_loading: 'Loading', th_light: 'Light', th_dark: 'Dark', th_auto: 'Auto',
    dens_comfortable: 'Comfortable', dens_compact: 'Compact',
    orb_idle: 'Sarah is ready', orb_listening: 'Sarah is listening', orb_thinking: 'Sarah is thinking', orb_speaking: 'Sarah is speaking', orb_handoff: 'Sarah is handing off', orb_emergency: 'Emergency call in progress', orb_offline: 'Sarah is offline',
    err_title: 'Two data sources are slow, so numbers may be a few minutes behind.', err_details: 'Details', err_src1: 'Call log', err_src1d: 'About 4 minutes behind.', err_src2: 'Calendar sync', err_src2d: 'Responding slowly.',
    err_note: 'Health checks and integration checks run again when you retry.', err_fixed: 'Data is up to date.',
    k_calls: 'Calls handled', k_rate: 'Answer rate', k_booked: 'Jobs booked', k_after: 'After-hours calls', k_emerg: 'Emergencies', k_recovered: 'Recovered',
    def_calls: 'Calls Sarah picked up and saw through to an outcome, including spam she screened.', def_rate: 'Share of incoming calls Sarah picked up before the caller hung up.',
    def_booked: 'Visits Sarah put on your calendar and confirmed by text.', def_after: 'Calls answered outside 7 AM to 6 PM Monday to Saturday, plus all of Sunday.',
    def_emerg: 'Calls Sarah flagged as urgent, such as a burst pipe or no heat.', def_recovered: 'Estimated value of jobs booked from calls that would otherwise have gone to voicemail, last 7 days.',
    o_booked: 'Booked', o_info: 'Info', o_spam: 'Spam', o_transferred: 'Transferred', o_waiting: 'Needs you', o_urgent: 'Urgent',
    th_time: 'Time', th_caller: 'Caller', th_topic: 'Topic', th_outcome: 'Outcome', th_dur: 'Duration', th_val: 'Est. value',
    f_all: 'All', f_booked: 'Booked', f_waiting: 'Needs you', f_after: 'After hours', rc_title: 'Recent calls', rc_none: 'No calls match this filter.', rc_open: 'Open details', rc_sortby: 'Sort by {c}',
    c_vol: 'Call volume, 30 days', c_cur: 'Last 30 days', c_prev: 'Prior 30 days', c_hint: 'Use arrow keys to move between days.', c_total: 'calls',
    c_hourly: 'Yesterday, hour by hour', c_biz: 'Business hours', c_after: 'After hours', c_heat: 'When people call', c_heatsub: 'Calls by day and hour, last 30 days', c_few: 'Fewer', c_more: 'More', c_donut: 'What calls turn into', c_cells: 'Use arrow keys to move between cells.',
    c_annot: 'Cold snap: {n} calls', c_day: 'Day', c_hour: 'Hour', c_calls: 'Calls', c_share: 'Share',
    sum_area: 'Sarah handled {total} calls in 30 days, {delta} versus the prior 30. Busiest day: {day} with {peak} calls.',
    sum_hourly: 'Yesterday {biz} calls came in during business hours and {after} after hours. Busiest hours: {hours}.',
    sum_heat: 'Busiest slot: {slot} with {n} calls. {after} of {total} calls came after hours.',
    sum_donut: '{booked} of {total} calls ended in a booking ({p}). {info} were information requests.',
    up: 'up {v}', down: 'down {v}',
    q_title: 'Needs your attention', q_done: 'Marked done', q_dismissed: 'Dismissed', q_call: 'Call back', q_markdone: 'Mark done', q_dismiss: 'Dismiss', q_why: 'Why it’s here', q_review: 'Review',
    sev_needs: 'Needs attention', sev_look: 'Worth a look', sev_clear: 'All clear',
    p_caller: 'Caller', p_phone: 'Phone', p_when: 'When', p_outcome: 'Outcome', p_dur: 'Duration', p_val: 'Estimated value', p_note: 'Sarah’s note',
    in_start: 'Get started', m_sub: 'Reach customers who haven’t called in a while.', i_sub: 'Send and track invoices from completed jobs.',
    m_new: 'New campaign', m_first: 'Start your first campaign', m_empty: '126 customers haven’t had service in over a year. A tune-up reminder is the usual first campaign.', m_empty_a: 'See a sample campaign',
    m_k1: 'Customers reached', m_k2: 'Replies', m_k3: 'Jobs booked', m_k4: 'Estimated revenue', m_kdash: 'Numbers start after your first send.',
    m_col1: 'Campaign', m_col2: 'Status', m_col3: 'Sent', m_col4: 'Replies', m_col5: 'Booked', m_sent: 'Sent', m_sched: 'Scheduled',
    i_new: 'New invoice', i_first: 'Send your first invoice', i_empty: 'Invoices are created from completed jobs. Your first one shows up here when a job is marked done.', i_empty_a: 'See completed jobs',
    i_k1: 'Outstanding', i_k2: 'Paid this month', i_k3: 'Overdue', i_k4: 'Average days to pay', i_kdash: 'Totals start with your first invoice.',
    i_col1: 'Customer', i_col2: 'Status', i_col3: 'Amount', i_col4: 'Due', i_paid: 'Paid', i_sentst: 'Sent', i_over: 'Overdue',
    not_in_mock: '{x} is not part of this mock.', copied: 'Copied',
  },
  fa: {
    brand: 'ویریک', biz: 'ریورا لوله‌کشی و گرمایش', overview: 'نمای کلی', marketing: 'بازاریابی', invoicing: 'صورت‌حساب', calls: 'تماس‌ها', jobs: 'کارها',
    back: 'بازگشت', retry: 'تلاش دوباره', checking: 'در حال بررسی', undo: 'برگرداندن', close: 'بستن', showTable: 'نمایش جدول', hideTable: 'پنهان کردن جدول', pts: 'واحد', vsPrior: 'نسبت به ۳۰ روز قبل', vsPrior7: 'نسبت به هفته‌ی قبل',
    d_preview: 'کنترل‌های پیش‌نمایش', d_state: 'وضعیت', d_theme: 'پوسته', d_lang: 'زبان', d_digits: 'ارقام', d_density: 'تراکم',
    s_new: 'تازه', s_active: 'فعال', s_error: 'خطا', s_loading: 'بارگذاری', th_light: 'روشن', th_dark: 'تیره', th_auto: 'خودکار',
    dens_comfortable: 'راحت', dens_compact: 'فشرده',
    orb_idle: 'سارا آماده است', orb_listening: 'سارا در حال گوش دادن است', orb_thinking: 'سارا در حال فکر کردن است', orb_speaking: 'سارا در حال صحبت است', orb_handoff: 'سارا در حال واگذاری تماس است', orb_emergency: 'تماس اورژانسی در جریان است', orb_offline: 'سارا آفلاین است',
    err_title: 'دو منبع داده کند است؛ ممکن است اعداد چند دقیقه عقب باشند.', err_details: 'جزئیات', err_src1: 'گزارش تماس‌ها', err_src1d: 'حدود ۴ دقیقه عقب است.', err_src2: 'همگام‌سازی تقویم', err_src2d: 'با تأخیر پاسخ می‌دهد.',
    err_note: 'با تلاش دوباره، بررسی سلامت و اتصال‌ها هم دوباره اجرا می‌شود.', err_fixed: 'داده‌ها به‌روز است.',
    k_calls: 'تماس‌های پاسخ‌داده‌شده', k_rate: 'نرخ پاسخ‌گویی', k_booked: 'کارهای رزروشده', k_after: 'تماس‌های خارج از ساعت کاری', k_emerg: 'موارد اورژانسی', k_recovered: 'بازیابی‌شده',
    def_calls: 'تماس‌هایی که سارا پاسخ داد و تا نتیجه پیش برد، از جمله هرزتماس‌هایی که غربال کرد.', def_rate: 'سهم تماس‌های ورودی که سارا پیش از قطع‌شدن توسط مشتری پاسخ داد.',
    def_booked: 'ویزیت‌هایی که سارا در تقویم شما ثبت و با پیامک تأیید کرد.', def_after: 'تماس‌هایی که بیرون از ساعت ۷ صبح تا ۶ عصر دوشنبه تا شنبه پاسخ داده شد، به‌علاوه‌ی تمام روز یکشنبه.',
    def_emerg: 'تماس‌هایی که سارا فوری تشخیص داد، مثل ترکیدگی لوله یا قطع گرمایش.', def_recovered: 'ارزش تخمینی کارهایی که از تماس‌های بی‌پاسخ (پیام‌گیر) رزرو شد، ۷ روز اخیر.',
    o_booked: 'رزرو شد', o_info: 'اطلاعات', o_spam: 'هرزتماس', o_transferred: 'منتقل شد', o_waiting: 'منتظر شما', o_urgent: 'فوری',
    th_time: 'زمان', th_caller: 'تماس‌گیرنده', th_topic: 'موضوع', th_outcome: 'نتیجه', th_dur: 'مدت', th_val: 'ارزش تخمینی',
    f_all: 'همه', f_booked: 'رزروشده', f_waiting: 'منتظر شما', f_after: 'خارج از ساعت کاری', rc_title: 'تماس‌های اخیر', rc_none: 'تماسی با این فیلتر پیدا نشد.', rc_open: 'باز کردن جزئیات', rc_sortby: 'مرتب‌سازی بر اساس {c}',
    c_vol: 'حجم تماس، ۳۰ روز', c_cur: '۳۰ روز اخیر', c_prev: '۳۰ روز قبل', c_hint: 'با کلیدهای جهت‌دار بین روزها حرکت کنید.', c_total: 'تماس',
    c_hourly: 'دیروز، ساعت‌به‌ساعت', c_biz: 'ساعت کاری', c_after: 'خارج از ساعت کاری', c_heat: 'مشتری‌ها چه ساعتی تماس می‌گیرند', c_heatsub: 'تماس‌ها بر اساس روز و ساعت، ۳۰ روز اخیر', c_few: 'کمتر', c_more: 'بیشتر', c_donut: 'تماس‌ها به چه نتیجه‌ای می‌رسند', c_cells: 'با کلیدهای جهت‌دار بین خانه‌ها حرکت کنید.',
    c_annot: 'سرمای شدید: {n} تماس', c_day: 'روز', c_hour: 'ساعت', c_calls: 'تماس', c_share: 'سهم',
    sum_area: 'سارا در ۳۰ روز {total} تماس را پاسخ داد؛ {delta} نسبت به ۳۰ روز قبل. شلوغ‌ترین روز: {day} با {peak} تماس.',
    sum_hourly: 'دیروز {biz} تماس در ساعت کاری و {after} تماس خارج از آن رسید. شلوغ‌ترین ساعت‌ها: {hours}.',
    sum_heat: 'شلوغ‌ترین بازه: {slot} با {n} تماس. {after} از {total} تماس خارج از ساعت کاری بود.',
    sum_donut: '{booked} از {total} تماس به رزرو رسید ({p}). {info} مورد درخواست اطلاعات بود.',
    up: '{v} افزایش', down: '{v} کاهش',
    q_title: 'نیاز به توجه شما', q_done: 'انجام‌شده ثبت شد', q_dismissed: 'کنار گذاشته شد', q_call: 'تماس بگیرید', q_markdone: 'انجام شد', q_dismiss: 'کنار گذاشتن', q_why: 'چرا اینجاست', q_review: 'بازبینی',
    sev_needs: 'نیاز به توجه', sev_look: 'ارزش یک نگاه', sev_clear: 'همه‌چیز مرتب',
    p_caller: 'تماس‌گیرنده', p_phone: 'تلفن', p_when: 'زمان', p_outcome: 'نتیجه', p_dur: 'مدت', p_val: 'ارزش تخمینی', p_note: 'یادداشت سارا',
    in_start: 'شروع کنید', m_sub: 'به مشتری‌هایی که مدتی تماس نگرفته‌اند برسید.', i_sub: 'از کارهای انجام‌شده صورت‌حساب بفرستید و پیگیری کنید.',
    m_new: 'کمپین تازه', m_first: 'اولین کمپین را شروع کنید', m_empty: '۱۲۶ مشتری بیش از یک سال است سرویس نگرفته‌اند. یادآوری سرویس معمولاً اولین کمپین است.', m_empty_a: 'نمونه‌ی یک کمپین را ببینید',
    m_k1: 'مشتریان دریافت‌کننده', m_k2: 'پاسخ‌ها', m_k3: 'کارهای رزروشده', m_k4: 'درآمد تخمینی', m_kdash: 'اعداد بعد از اولین ارسال شروع می‌شوند.',
    m_col1: 'کمپین', m_col2: 'وضعیت', m_col3: 'ارسال', m_col4: 'پاسخ', m_col5: 'رزرو', m_sent: 'ارسال شد', m_sched: 'زمان‌بندی‌شده',
    i_new: 'صورت‌حساب تازه', i_first: 'اولین صورت‌حساب را بفرستید', i_empty: 'صورت‌حساب‌ها از کارهای انجام‌شده ساخته می‌شوند. اولین مورد وقتی کاری تمام شد اینجا می‌آید.', i_empty_a: 'کارهای انجام‌شده را ببینید',
    i_k1: 'پرداخت‌نشده', i_k2: 'پرداخت‌شده در این ماه', i_k3: 'سررسید گذشته', i_k4: 'میانگین روز تا پرداخت', i_kdash: 'جمع‌ها با اولین صورت‌حساب شروع می‌شوند.',
    i_col1: 'مشتری', i_col2: 'وضعیت', i_col3: 'مبلغ', i_col4: 'سررسید', i_paid: 'پرداخت شد', i_sentst: 'ارسال شد', i_over: 'سررسید گذشته',
    not_in_mock: '{x} بخشی از این نمونه نیست.', copied: 'کپی شد',
  },
});

/* ───────── Hand-drawn SVG charts (viz tokens only). Each chart is drawn at its real pixel width so text stays ≥12px. ───────── */
V.charts = (() => {
  const { t, n, esc, dateShort, wd, clock } = V;
  const D = () => V.data;
  const col = k => `rgb(var(--${k}))`;
  const topRound = (x, y, w, h, r) => { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
  const OUT = { booked: 'viz-2', info: 'viz-7', transferred: 'viz-5', spam: 'viz-8' };
  const SEQ = ['viz-seq-1', 'viz-seq-3', 'viz-seq-5', 'viz-seq-7', 'viz-seq-9'];
  const dayName = i => wd(V.utc(2026, 12, 14 + i));            // row 0 = Monday
  const hourSlot = h => `${clock(h)}`;

  /* Inline sparkline (decorative: the number beside it carries the meaning) */
  function spark(vals, w = 80, h = 24) {
    const mn = Math.min(...vals), mx = Math.max(...vals), sx = i => 3 + (i * (w - 6)) / (vals.length - 1), sy = v => h - 3 - ((v - mn) / (mx - mn || 1)) * (h - 6);
    const pts = vals.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" style="fill:none;stroke:${col('viz-2')};stroke-width:2;stroke-linecap:round;stroke-linejoin:round"/><circle cx="${sx(vals.length - 1)}" cy="${sy(vals[vals.length - 1])}" r="3" style="fill:${col('viz-2')};stroke:${col('bg-secondary')};stroke-width:2"/></svg>`;
  }
  /* Progress ring: real step counts, no invented percentages */
  function ring(done, total, size = 56) {
    const sw = 6, r = (size - sw) / 2, c = 2 * Math.PI * r, len = (done / total) * c;
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(t('ring_label', { d: n(done), t: n(total) }))}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" style="fill:none;stroke:${col('border-default')};stroke-width:${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" transform="rotate(-90 ${size / 2} ${size / 2})" style="fill:none;stroke:${col('cta-fill')};stroke-width:${sw};stroke-linecap:round" stroke-dasharray="${len} ${c}"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" style="font:600 ${size > 48 ? 16 : 13}px var(--font-sans);fill:${col('text-primary')}">${n(done)}/${n(total)}</text></svg>`;
  }

  /* ── 30-day area chart with prior-period dashed line, crosshair + keyboard ── */
  function area(el) {
    const d = D(), W = Math.max(260, el.clientWidth), annot = el.dataset.annot === '1', H = +el.dataset.h || 220;
    const m = { l: 32, r: 10, t: annot ? 40 : 12, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b, N = d.days.length;
    const ymax = Math.ceil(Math.max(1, ...d.answered, ...d.prev) / 10) * 10, x = i => m.l + (i * iw) / (N - 1), y = v => m.t + ih - (v / ymax) * ih;
    const line = a => 'M' + a.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('L');
    const ticks = [0, ymax / 2, ymax].map(v => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="central">${n(v)}</text>`).join('');
    const xl = [0, 7, 14, 21, 29].map((i, k, a) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === a.length - 1 ? 'end' : 'middle'}">${dateShort(d.days[i])}</text>`).join('');
    const sp = d.spike, side = x(sp) > W / 2;
    const ann = annot ? `<line x1="${x(sp)}" x2="${x(sp)}" y1="${y(d.answered[sp]) - 7}" y2="${m.t - 10}" style="stroke:${col('text-muted')};stroke-width:1;stroke-dasharray:2 3"/><circle cx="${x(sp)}" cy="${y(d.answered[sp])}" r="5" style="fill:${col('bg-secondary')};stroke:${col('text-primary')};stroke-width:2"/>` : '';
    const label = annot ? `<div class="annot" style="position:absolute;top:0;${side ? `right:${W - x(sp) - 2}px;text-align:end` : `left:${x(sp) - 2}px`};font-size:13px;line-height:1.3;color:rgb(var(--text-primary));white-space:nowrap;direction:${document.documentElement.dir}"><b>${dateShort(d.days[sp])}</b> · ${esc(t('c_annot', { n: n(d.answered[sp]) }))}</div>` : '';
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(el.dataset.label)}">${ticks}${xl}
      <path d="${line(d.answered)}L${x(N - 1)},${y(0)}L${x(0)},${y(0)}Z" style="fill:${col('viz-2')};opacity:.12"/>
      <path d="${line(d.prev)}" style="fill:none;stroke:${col('graphic-muted')};stroke-width:2;stroke-dasharray:5 4"/>
      <path d="${line(d.answered)}" style="fill:none;stroke:${col('viz-2')};stroke-width:2;stroke-linejoin:round"/>
      ${ann}<circle cx="${x(N - 1)}" cy="${y(d.answered[N - 1])}" r="4" style="fill:${col('viz-2')};stroke:${col('bg-secondary')};stroke-width:2"/>
      <line class="xh" y1="${m.t}" y2="${m.t + ih}" style="stroke:${col('text-muted')};stroke-width:1;opacity:0"/><circle class="hv" r="5" style="fill:${col('viz-2')};stroke:${col('bg-secondary')};stroke-width:2;opacity:0"/></svg>${label}
      <div class="plot-focus" tabindex="0" role="application" aria-roledescription="chart" aria-label="${esc(el.dataset.label + '. ' + t('c_hint'))}"></div>`;
    const xh = el.querySelector('.xh'), hv = el.querySelector('.hv'), fo = el.querySelector('.plot-focus'); let idx = N - 1;
    const show = i => {
      idx = Math.max(0, Math.min(N - 1, i)); const diff = d.answered[idx] - d.prev[idx];
      xh.setAttribute('x1', x(idx)); xh.setAttribute('x2', x(idx)); xh.style.opacity = 1; hv.setAttribute('cx', x(idx)); hv.setAttribute('cy', y(d.answered[idx])); hv.style.opacity = 1;
      const r = el.getBoundingClientRect(), head = `${wd(d.days[idx])}, ${dateShort(d.days[idx])}`;
      V.tip.at(`<b>${head}</b><br>${esc(t('c_cur'))}: ${n(d.answered[idx])}<br><span class="tip__muted">${esc(t('c_prev'))}: ${n(d.prev[idx])} (${V.sign(diff)}${n(Math.abs(diff))})</span>`, r.left + x(idx), r.top + y(d.answered[idx]));
      fo.setAttribute('aria-label', `${head}: ${n(d.answered[idx])} ${t('c_total')}, ${t('c_prev')}: ${n(d.prev[idx])}`);
    };
    const hide = () => { xh.style.opacity = 0; hv.style.opacity = 0; V.tip.hide(); };
    el.onpointermove = e => { const r = el.getBoundingClientRect(); show(Math.round(((e.clientX - r.left - m.l) / iw) * (N - 1))); };
    el.onpointerleave = () => { if (document.activeElement !== fo) hide(); };
    fo.onfocus = () => show(idx); fo.onblur = hide;
    fo.onkeydown = e => { const k = { ArrowRight: idx + 1, ArrowLeft: idx - 1, Home: 0, End: N - 1 }[e.key]; if (k !== undefined) { e.preventDefault(); show(k); } };
  }

  /* ── Hourly stacked bars ── */
  function hourly(el) {
    const d = D(), W = Math.max(260, el.clientWidth), H = +el.dataset.h || 160, m = { l: 24, r: 4, t: 8, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / 24, bw = Math.max(6, step * 0.62);
    const biz = h => d.hourly[h] - d.hourlyAfter[h], aft = h => d.hourly[h] - biz(h);
    const ymax = Math.max(...d.hourly) + 1, y = v => m.t + ih - (v / ymax) * ih;
    const grid = Array.from({ length: ymax + 1 }, (_, v) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v)}" text-anchor="end" dominant-baseline="central">${n(v)}</text>`).join('');
    let bars = '';
    for (let h = 0; h < 24; h++) {
      const bx = m.l + h * step + (step - bw) / 2, b = biz(h), a = aft(h), hb = (b / ymax) * ih, ha = (a / ymax) * ih;
      if (b) bars += `<path d="${topRound(bx, y(b), bw, hb, 3)}" style="fill:${col('viz-2')}"/>`;
      if (a) bars += `<path d="${topRound(bx, y(a + b) , bw, ha - (b ? 2 : 0), 3)}" style="fill:${col('viz-5')}" transform="translate(0 ${b ? 0 : 0})"/>`;
      const tipH = `<b>${clock(h)}–${clock((h + 1) % 24)}</b><br>${esc(t('c_biz'))}: ${n(b)}<br>${esc(t('c_after'))}: ${n(a)}`;
      bars += `<rect x="${m.l + h * step}" y="${m.t}" width="${step}" height="${ih}" style="fill:transparent" data-tip="${esc(tipH)}"/>`;
    }
    const xl = [0, 6, 12, 18].map(h => `<text x="${m.l + h * step}" y="${H - 6}" text-anchor="start">${clock(h)}</text>`).join('');
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(el.dataset.label)}">${grid}<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>${bars}${xl}</svg>`;
  }

  /* ── Heatmap, day × hour, sequential single hue ── */
  function heat(el) {
    const d = D(), W = Math.max(280, el.clientWidth), lw = 34, cw = (W - lw) / 24, ch = 18, gap = 2, top = 18, H = top + 7 * (ch + gap) + 4, mx = Math.max(...d.heat);
    const bucket = v => (v === 0 ? 0 : v / mx < 0.25 ? 1 : v / mx < 0.5 ? 2 : v / mx < 0.75 ? 3 : 4);
    let cells = '';
    d.heat.forEach((v, i) => {
      const r = Math.floor(i / 24), c = i % 24, tp = `<b>${dayName(r)}, ${clock(c)}</b><br>${n(v)} ${esc(t('c_total'))}`;
      cells += `<rect data-i="${i}" x="${lw + c * cw}" y="${top + r * (ch + gap)}" width="${Math.max(2, cw - gap)}" height="${ch}" rx="2" style="fill:${col(SEQ[bucket(v)])};stroke:${col('border-strong')};stroke-opacity:${bucket(v) < 2 ? .35 : 0};stroke-width:1" data-tip="${esc(tp)}"/>`;
    });
    const rl = Array.from({ length: 7 }, (_, r) => `<text x="0" y="${top + r * (ch + gap) + ch / 2}" dominant-baseline="central">${dayName(r)}</text>`).join('');
    const xl = [0, 6, 12, 18].map(h => `<text x="${lw + h * cw}" y="10" text-anchor="start">${clock(h)}</text>`).join('');
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(el.dataset.label)}">${rl}${xl}${cells}</svg><div class="plot-focus" tabindex="0" role="application" aria-roledescription="chart" aria-label="${esc(el.dataset.label + '. ' + t('c_cells'))}"></div>`;
    const fo = el.querySelector('.plot-focus'); let cur = 9;
    const show = i => {
      cur = Math.max(0, Math.min(167, i)); const r = Math.floor(cur / 24), c = cur % 24, b = el.getBoundingClientRect();
      V.tip.at(`<b>${dayName(r)}, ${clock(c)}</b><br>${n(d.heat[cur])} ${esc(t('c_total'))}`, b.left + lw + c * cw + cw / 2, b.top + top + r * (ch + gap));
      fo.setAttribute('aria-label', `${dayName(r)}, ${clock(c)}: ${n(d.heat[cur])} ${t('c_total')}`);
    };
    fo.onfocus = () => show(cur); fo.onblur = V.tip.hide;
    fo.onkeydown = e => { const k = { ArrowRight: cur + 1, ArrowLeft: cur - 1, ArrowDown: cur + 24, ArrowUp: cur - 24, Home: cur - (cur % 24), End: cur - (cur % 24) + 23 }[e.key]; if (k !== undefined) { e.preventDefault(); show(k); } };
  }

  /* ── Donut with legend (counts shown, never colour-only) ── */
  function donut(el) {
    const d = D(), total = d.total, size = 148, r = 56, c = 2 * Math.PI * r, keys = ['booked', 'info', 'transferred', 'spam']; let acc = 0, arcs = '';
    keys.forEach(k => {
      const len = (d.outcomes[k] / (total || 1)) * c, tp = `<b>${esc(t('o_' + k))}</b><br>${n(d.outcomes[k])} · ${V.pct((d.outcomes[k] / (total || 1)) * 100, 0)}`;
      arcs += `<circle cx="74" cy="74" r="${r}" data-tip="${esc(tp)}" style="fill:none;stroke:${col(OUT[k])};stroke-width:20" stroke-dasharray="${Math.max(0, len - 2.5)} ${c}" stroke-dashoffset="${-acc}"/>`; acc += len;
    });
    const rows = keys.map(k => `<li style="display:flex;align-items:center;gap:8px;font-size:14px;min-block-size:28px"><i class="sq" style="inline-size:10px;block-size:10px;border-radius:2px;background:${col(OUT[k])};flex:none"></i><span style="flex:1">${esc(t('o_' + k))}</span><b style="font-weight:600">${n(d.outcomes[k])}</b><span class="t-muted" style="inline-size:42px;text-align:end;font-size:13px">${V.pct((d.outcomes[k] / (total || 1)) * 100, 0)}</span></li>`).join('');
    el.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:16px 24px';
    el.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(el.dataset.label)}" style="flex:none"><g transform="rotate(-90 74 74)">${arcs}</g><text x="74" y="70" text-anchor="middle" style="font:600 26px var(--font-sans);fill:${col('text-primary')}">${n(total)}</text><text x="74" y="90" text-anchor="middle">${esc(t('c_total'))}</text></svg><ul style="flex:1 1 180px;min-inline-size:0;direction:${document.documentElement.dir}">${rows}</ul>`;
  }

  const draw = { area, hourly, heat, donut };
  const ro = new ResizeObserver(es => es.forEach(e => { const el = e.target, w = Math.round(e.contentRect.width); if (el.dataset.w && Math.abs(+el.dataset.w - w) > 1) { el.dataset.w = w; draw[el.dataset.chart](el); } }));
  function mount(rootEl = document) {
    ro.disconnect();
    V.$$('.chart[data-chart]', rootEl).forEach(el => { el.dataset.w = Math.round(el.clientWidth); draw[el.dataset.chart](el); ro.observe(el); });
  }

  /* ── Text summary + alternative data table for each chart (accessibility) ── */
  function summary(kind) {
    const d = D();
    if (kind === 'area') { const dl = d.prevTotal ? ((d.total - d.prevTotal) / d.prevTotal) * 100 : 0; return t('sum_area', { total: n(d.total), delta: t(dl >= 0 ? 'up' : 'down', { v: n(Math.abs(dl), { maximumFractionDigits: 0 }) + '%' }), day: dateShort(d.days[d.spike]), peak: n(d.answered[d.spike]) }); }
    if (kind === 'hourly') { const top = d.hourly.map((v, h) => [v, h]).filter(a => a[0] === Math.max(...d.hourly)).map(a => clock(a[1])).join(', '); const a = d.hourlyAfter.reduce((s, v) => s + v, 0); return t('sum_hourly', { biz: n(d.hourly.reduce((s, v) => s + v, 0) - a), after: n(a), hours: top }); }
    if (kind === 'heat') { const i = d.heat.indexOf(Math.max(...d.heat)); return t('sum_heat', { slot: `${dayName(Math.floor(i / 24))}, ${clock(i % 24)}`, n: n(d.heat[i]), after: n(d.afterHours), total: n(d.total) }); }
    if (kind === 'donut') return t('sum_donut', { booked: n(d.outcomes.booked), total: n(d.total), p: V.pct((d.outcomes.booked / (d.total || 1)) * 100, 0), info: n(d.outcomes.info) });
  }
  function table(kind) {
    const d = D(); let head = [], rows = [];
    if (kind === 'area') { head = [t('c_day'), t('c_cur'), t('c_prev')]; rows = d.days.map((x, i) => [`${wd(x)}, ${dateShort(x)}`, n(d.answered[i]), n(d.prev[i])]); }
    if (kind === 'hourly') { head = [t('c_hour'), t('c_biz'), t('c_after')]; rows = d.hourly.map((v, h) => [clock(h), n(v - d.hourlyAfter[h]), n(d.hourlyAfter[h])]).filter((r, h) => d.hourly[h] > 0); }
    if (kind === 'heat') { head = [t('c_day'), ...[0, 3, 6, 9, 12, 15, 18, 21].map(h => clock(h) + '+')]; rows = Array.from({ length: 7 }, (_, r) => [dayName(r), ...[0, 3, 6, 9, 12, 15, 18, 21].map(h => n(d.heat.slice(r * 24 + h, r * 24 + h + 3).reduce((s, v) => s + v, 0)))]); }
    if (kind === 'donut') { head = [t('th_outcome'), t('c_calls'), t('c_share')]; rows = Object.keys(d.outcomes).map(k => [t('o_' + k), n(d.outcomes[k]), V.pct((d.outcomes[k] / (d.total || 1)) * 100, 0)]); }
    return `<table><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row" style="font-weight:500;color:rgb(var(--text-primary))">${c}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const LEG = {
    area: () => `<span><i style="background:${col('viz-2')}"></i>${esc(t('c_cur'))}</span><span><i style="background:repeating-linear-gradient(90deg,${col('graphic-muted')} 0 5px,transparent 5px 9px)"></i>${esc(t('c_prev'))}</span>`,
    hourly: () => `<span><i class="sq" style="background:${col('viz-2')}"></i>${esc(t('c_biz'))}</span><span><i class="sq" style="background:${col('viz-5')}"></i>${esc(t('c_after'))}</span>`,
    heat: () => `<span style="display:inline-flex;align-items:center;gap:6px">${esc(t('c_few'))} ${SEQ.map(s => `<i class="sq" style="background:${col(s)};margin:0;outline:1px solid rgb(var(--border-default));outline-offset:-1px"></i>`).join('')} ${esc(t('c_more'))}</span>`,
    donut: () => '',
  };
  /* Block = title + sentence summary + chart + legend + table toggle */
  function block({ kind, title, sub = '', h = 200, annot = false, hideTitle = false }) {
    const label = `${title}. ${summary(kind)}`, id = `tb-${kind}-${Math.random().toString(36).slice(2, 6)}`;
    return `${hideTitle ? '' : `<div class="card__head"><h2>${esc(title)}</h2>${sub ? `<span class="t-note">${esc(sub)}</span>` : ''}</div>`}
      <p class="chart-sum">${esc(summary(kind))}</p>
      <div class="chart" data-chart="${kind}" data-h="${h}" ${annot ? 'data-annot="1"' : ''} data-label="${esc(label)}" style="min-block-size:${kind === 'donut' ? 148 : h}px"></div>
      ${LEG[kind]() ? `<div class="chart-legend">${LEG[kind]()}</div>` : ''}
      <button class="linkbtn toggle-table" type="button" data-action="toggle-table" aria-expanded="false" aria-controls="${id}">${V.icon('table')} <span>${esc(t('showTable'))}</span></button>
      <div class="chart-table" id="${id}" hidden>${table(kind)}</div>`;
  }
  V.on('toggle-table', b => {
    const box = document.getElementById(b.getAttribute('aria-controls')), open = box.hidden; box.hidden = !open;
    b.setAttribute('aria-expanded', open); b.querySelector('span').textContent = t(open ? 'hideTable' : 'showTable');
  });
  return { spark, ring, mount, block, summary };
})();

/* ───────── Shared UI blocks: calls table, queue + item panels, inner pages (Marketing / Invoicing) ───────── */
V.extend({
  en: { today: 'Today', ring_label: '{d} of {t} steps done', call_copy: 'Number copied', s_calling: 'Call back', p_next: 'Next step', rc_count: '{n} calls', skip: 'Skip to content' },
  fa: { today: 'امروز', ring_label: '{d} از {t} مرحله انجام شده', call_copy: 'شماره کپی شد', s_calling: 'تماس بگیرید', p_next: 'گام بعدی', rc_count: '{n} تماس', skip: 'رفتن به محتوا' },
});

/* Queue state: items the owner has handled (kept so Undo works) */
V.queue = (() => {
  const done = {};
  const items = sev => V.data.queue.filter(q => !done[q.id] && (!sev || q.sev === sev));
  const waiting = () => items('needs').length;
  function mark(id, how) {
    done[id] = how; api.review(id, true); V.closePanel(true);
    V.toast(V.t(how === 'done' ? 'q_done' : 'q_dismissed'), { undo: () => { delete done[id]; api.review(id, false); V.rerender(); } });
    V.rerender();
  }
  return { items, waiting, mark, reset: () => Object.keys(done).forEach(k => delete done[k]) };
})();
V.rerender = () => V.set({}, {});

V.fmtWhen = d => { const today = d.toISOString().slice(0, 10) === V.data.todayKey; return `${today ? V.t('today') : V.wd(d)}, ${V.clock(d.getUTCHours(), d.getUTCMinutes())}`; };
const outChip = (c, withExtra = true) => `<span style="display:inline-flex;flex-wrap:wrap;gap:6px;justify-content:flex-end"><span class="chip chip--${c.out}">${V.esc(V.t('o_' + c.out))}</span>${withExtra && c.waiting ? `<span class="chip chip--waiting">${V.esc(V.t('o_waiting'))}</span>` : ''}${withExtra && c.urgent ? `<span class="chip chip--urgent chip--plain">${V.esc(V.t('o_urgent'))}</span>` : ''}</span>`;

/* ── Item / call panels (drawer on desktop, bottom sheet on mobile) ── */
V.callPanel = (id, trigger) => {
  const c = V.data.calls.find(x => x.id === id), { t, esc, L } = V;
  const kv = `<dl class="kv"><dt>${esc(t('p_caller'))}</dt><dd><bdi>${esc(c.who)}</bdi></dd><dt>${esc(t('p_phone'))}</dt><dd><bdi dir="ltr">${V.dg(c.ph)}</bdi></dd><dt>${esc(t('p_when'))}</dt><dd>${V.fmtWhen(c.date)}</dd><dt>${esc(t('p_outcome'))}</dt><dd>${outChip(c)}</dd><dt>${esc(t('p_dur'))}</dt><dd>${V.dur(c.dur)}</dd><dt>${esc(t('p_val'))}</dt><dd>${c.val ? V.money(c.val) : '—'}</dd></dl>`;
  const body = `<h3 class="t-title" style="font-size:18px">${esc(L(c.topic))}</h3>${kv}<div><p class="t-eyebrow" style="margin-bottom:6px">${esc(t('p_note'))}</p><p>${esc(L(c.note))}</p></div>`;
  const foot = c.waiting ? `<button class="btn btn--primary" type="button" data-action="copy-number" data-ph="${esc(c.ph)}">${V.icon('phone')}${esc(t('q_call'))}</button>` : `<button class="btn btn--secondary" type="button" data-action="copy-number" data-ph="${esc(c.ph)}">${esc(t('p_phone'))}</button>`;
  V.panel({ title: L(c.topic), body, foot, trigger });
};
V.itemPanel = (id, trigger) => {
  const q = V.data.queue.find(x => x.id === id), { t, esc, L } = V, c = q.call && V.data.calls.find(x => x.id === q.call);
  const body = `<h3 class="t-title" style="font-size:18px">${esc(L(q.title))}</h3><div><p class="t-eyebrow" style="margin-bottom:6px">${esc(t('q_why'))}</p><p>${esc(L(q.why))}</p></div>${c ? `<dl class="kv"><dt>${esc(t('p_caller'))}</dt><dd><bdi>${esc(c.who)}</bdi></dd><dt>${esc(t('p_phone'))}</dt><dd><bdi dir="ltr">${V.dg(c.ph)}</bdi></dd><dt>${esc(t('p_when'))}</dt><dd>${V.fmtWhen(c.date)}</dd></dl><div><p class="t-eyebrow" style="margin-bottom:6px">${esc(t('p_note'))}</p><p>${esc(L(c.note))}</p></div>` : ''}`;
  const foot = `${c ? `<button class="btn btn--primary" type="button" data-action="copy-number" data-ph="${esc(c.ph)}">${V.icon('phone')}${esc(t('q_call'))}</button>` : `<button class="btn btn--primary" type="button" data-action="go-toast" data-x="${esc(L(q.act))}">${esc(L(q.act))}</button>`}<button class="btn btn--secondary" type="button" data-action="item-done" data-id="${id}">${V.icon('check')}${esc(t('q_markdone'))}</button><button class="btn btn--ghost" type="button" data-action="item-dismiss" data-id="${id}">${esc(t('q_dismiss'))}</button>`;
  V.panel({ title: L(q.title), body, foot, trigger });
};
V.on('open-call', b => V.callPanel(b.dataset.id, b));
V.on('open-item', b => V.itemPanel(b.dataset.id, b));
V.on('item-done', b => V.queue.mark(b.dataset.id, 'done'));
V.on('item-dismiss', b => V.queue.mark(b.dataset.id, 'dismissed'));
V.on('copy-number', b => { try { navigator.clipboard.writeText(b.dataset.ph).catch(() => {}); } catch (e) { /* clipboard may be refused in the viewer frame */ } V.toast(`${V.t('call_copy')}: ${V.dg(b.dataset.ph)}`); });
V.on('go-toast', b => api.go(b.dataset.x));
V.on('go', b => { if (b.dataset.view !== 'overview') api.go(b.dataset.view); });

/* ── Calls table: sort, quick filter, expandable rows, keyboard rows, density, card layout on phones ── */
V.calls = (() => {
  const st = { key: 'time', dir: 'desc', filter: 'all' };
  const cmp = { time: (a, b) => a.date - b.date, caller: (a, b) => a.who.localeCompare(b.who), outcome: (a, b) => a.out.localeCompare(b.out), dur: (a, b) => a.dur - b.dur, val: (a, b) => (a.val || 0) - (b.val || 0) };
  const filt = { all: () => true, booked: c => c.out === 'booked', waiting: c => c.waiting, after: c => c.after };
  const rows = () => V.data.calls.filter(filt[st.filter]).sort((a, b) => cmp[st.key](a, b) * (st.dir === 'asc' ? 1 : -1));
  const th = (k, label, cls = '') => { const on = st.key === k; return `<th scope="col" class="${cls}" ${on ? `aria-sort="${st.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}><button type="button" data-action="calls-sort" data-sort="${k}" aria-label="${V.esc(V.t('rc_sortby', { c: label }))}">${V.esc(label)}${on ? V.icon(st.dir === 'asc' ? 'up' : 'down') : ''}</button></th>`; };
  let limit = 25;
  V.on('calls-more', b => { limit += 25; refresh(b.closest('.calls'), '[data-action="calls-more"]'); });
  function body() {
    const { t, esc, L } = V, all = rows(), list = all.slice(0, limit);
    if (!list.length) return `<p class="t-note" style="padding:16px 0">${esc(t('rc_none'))}</p>`;
    return `<div class="tablewrap"><table class="dtable ${V.calls.stack ? 'is-stack' : 'is-responsive'}"><thead><tr>${th('time', t('th_time'))}${th('caller', t('th_caller'))}<th scope="col">${esc(t('th_topic'))}</th>${th('outcome', t('th_outcome'))}${th('dur', t('th_dur'), 'num-col')}${th('val', t('th_val'), 'num-col')}</tr></thead><tbody>${list.map(c => `
      <tr class="row" data-id="${c.id}"><td class="c-meta"><span class="t-note">${V.fmtWhen(c.date)}</span></td>
        <td class="c-main"><button class="rowbtn" type="button" data-action="calls-toggle" data-id="${c.id}" aria-expanded="${!!open[c.id]}" aria-controls="d-${c.id}">${V.icon('chevR')}<span><bdi>${esc(c.who)}</bdi><span class="subline"><bdi dir="ltr">${V.dg(c.ph)}</bdi></span></span></button></td>
        <td class="c-sub">${esc(L(c.topic))}</td><td class="c-status">${outChip(c)}</td><td class="num-col c-more">${V.dur(c.dur)}</td><td class="num-col c-more">${c.val ? V.money(c.val) : '—'}</td></tr>
      <tr class="detail" id="d-${c.id}" ${open[c.id] ? '' : 'hidden'}><td colspan="6"><p>${esc(L(c.note))}</p><p style="margin-top:8px"><button class="linkbtn" type="button" data-action="open-call" data-id="${c.id}" data-fk="call-${c.id}">${esc(t('rc_open'))}</button></p></td></tr>`).join('')}</tbody></table></div>${all.length > limit ? `<button class="linkbtn" type="button" data-action="calls-more">${api.lang === 'fa' ? 'نمایش بیشتر' : 'Show more'} (${all.length - limit})</button>` : ''}`;
  }
  const open = {};
  function html({ title = true } = {}) {
    const { t, esc } = V, F = [['all', 'f_all'], ['booked', 'f_booked'], ['waiting', 'f_waiting'], ['after', 'f_after']];
    return `<div class="calls">
      <div class="card__head" style="flex-wrap:wrap">${title ? `<h2>${esc(t('rc_title'))}</h2>` : '<span></span>'}
        <div class="seg" role="group" aria-label="${esc(t('d_density'))}">${['comfortable', 'compact'].map(d => `<button type="button" data-action="calls-density" data-v="${d}" aria-pressed="${V.S.density === d}">${esc(t('dens_' + d))}</button>`).join('')}</div></div>
      <div class="filters" role="group" aria-label="${esc(t('rc_title'))}" style="margin-bottom:8px">${F.map(([k, l]) => `<button class="pill" type="button" data-action="calls-filter" data-v="${k}" aria-pressed="${st.filter === k}">${esc(t(l))}</button>`).join('')}</div>
      <div class="calls__body">${body()}</div></div>`;
  }
  const refresh = (host, focusSel) => { host.querySelector('.calls__body').innerHTML = body(); if (focusSel) host.querySelector(focusSel)?.focus(); };
  V.on('calls-sort', b => { const k = b.dataset.sort; st.dir = st.key === k ? (st.dir === 'asc' ? 'desc' : 'asc') : (k === 'caller' || k === 'outcome' ? 'asc' : 'desc'); st.key = k; refresh(b.closest('.calls'), `[data-sort="${k}"]`); });
  V.on('calls-filter', b => { st.filter = b.dataset.v; const h = b.closest('.calls'); V.$$('[data-action="calls-filter"]', h).forEach(x => x.setAttribute('aria-pressed', x === b)); refresh(h); V.say(V.t('rc_count', { n: V.n(rows().length) })); });
  V.on('calls-density', b => { V.S.density = b.dataset.v; V.applyEnv(); V.$$('[data-action="calls-density"]', b.closest('.calls')).forEach(x => x.setAttribute('aria-pressed', x === b)); });
  V.on('calls-toggle', b => { const id = b.dataset.id, d = document.getElementById('d-' + id); open[id] = d.hidden; d.hidden = !d.hidden; b.setAttribute('aria-expanded', open[id]); });
  listen('keydown', e => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !e.target.matches?.('.rowbtn')) return;
    const all = V.$$('.rowbtn', e.target.closest('table')), i = all.indexOf(e.target), nx = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (nx) { e.preventDefault(); nx.focus(); }
  });
  return { html, stack: false };
})();

/* ── Compact KPI strip + simple tables for inner pages ── */
V.kpiStrip = items => `<dl class="kpistrip">${items.map(([l, v]) => `<div><dt>${V.esc(l)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
V.inner = kind => {
  const { t, esc, L, n, money } = V, isM = kind === 'marketing', st = V.S.state, d = V.data;
  const head = `<div class="pagehead"><div style="display:grid;gap:10px;justify-items:start"><button class="back" type="button" data-action="go" data-view="overview">${V.icon('left', 'mirror')}${esc(t('overview'))}</button><div><h1 class="t-title" id="view-title" tabindex="-1" data-focus-target style="outline:none">${esc(t(isM ? 'marketing' : 'invoicing'))}</h1><p>${esc(t(isM ? 'm_sub' : 'i_sub'))}</p></div></div>
    ${st === 'loading' ? '' : `<button class="btn btn--primary" type="button" data-action="go-toast" data-x="${esc(t(st === 'new' ? (isM ? 'm_first' : 'i_first') : (isM ? 'm_new' : 'i_new')))}">${V.icon('plus')}${esc(t(st === 'new' ? (isM ? 'm_first' : 'i_first') : (isM ? 'm_new' : 'i_new')))}</button>`}</div>`;
  if (st === 'loading') return `<div style="display:grid;gap:20px">${head}${V.sk(76, '100%', 12)}<div class="card" style="display:grid;gap:12px">${Array.from({ length: 5 }, () => V.sk(44)).join('')}</div></div>`;
  const dash = '—', mk = d.marketing.rows, inv = d.invoices, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  let kpis, table;
  if (isM) {
    kpis = st === 'new' ? [[t('m_k1'), dash], [t('m_k2'), dash], [t('m_k3'), dash], [t('m_k4'), dash]] : [[t('m_k1'), n(sum(mk, r => r.sent))], [t('m_k2'), n(sum(mk, r => r.replies))], [t('m_k3'), n(sum(mk, r => r.booked))], [t('m_k4'), money(sum(mk, r => r.booked) * 306)]];
    table = st === 'new' ? `<div class="empty"><p>${esc(t('m_empty'))}</p><button class="btn btn--ghost" type="button" data-action="go-toast" data-x="${esc(t('m_empty_a'))}" style="padding-inline:0">${esc(t('m_empty_a'))}${V.icon('right', 'mirror')}</button></div>`
      : `<div class="tablewrap"><table class="dtable is-responsive"><thead><tr><th scope="col">${esc(t('m_col1'))}</th><th scope="col">${esc(t('m_col2'))}</th><th scope="col" class="num-col">${esc(t('m_col3'))}</th><th scope="col" class="num-col">${esc(t('m_col4'))}</th><th scope="col" class="num-col">${esc(t('m_col5'))}</th></tr></thead><tbody>${mk.map(r => `<tr class="row"><td class="c-main"><b style="font-weight:600">${esc(L(r.name))}</b><span class="subline">${esc(L(r.sub))}</span></td><td class="c-status"><span class="chip ${r.status === 'sent' ? 'chip--ok' : 'chip--info'}">${esc(t(r.status === 'sent' ? 'm_sent' : 'm_sched'))} · ${V.dateShort(r.date)}</span></td><td class="num-col c-meta" data-label="${esc(t('m_col4'))}">${n(r.replies)} / ${n(r.sent)}</td><td class="num-col c-more">${n(r.replies)}</td><td class="num-col c-more">${n(r.booked)}</td></tr>`).join('')}</tbody></table></div>`;
  } else {
    const open = inv.filter(x => x.status !== 'paid'), paid = inv.filter(x => x.status === 'paid'), over = inv.filter(x => x.status === 'overdue');
    kpis = st === 'new' ? [[t('i_k1'), dash], [t('i_k2'), dash], [t('i_k3'), dash], [t('i_k4'), dash]] : [[t('i_k1'), money(sum(open, x => x.amt))], [t('i_k2'), money(sum(paid, x => x.amt))], [t('i_k3'), money(sum(over, x => x.amt))], [t('i_k4'), n(9)]];
    const chip = s => `<span class="chip ${s === 'paid' ? 'chip--ok' : s === 'overdue' ? 'chip--danger' : 'chip--info'}">${esc(t(s === 'paid' ? 'i_paid' : s === 'overdue' ? 'i_over' : 'i_sentst'))}</span>`;
    table = st === 'new' ? `<div class="empty"><p>${esc(t('i_empty'))}</p><button class="btn btn--ghost" type="button" data-action="go-toast" data-x="${esc(t('i_empty_a'))}" style="padding-inline:0">${esc(t('i_empty_a'))}${V.icon('right', 'mirror')}</button></div>`
      : `<div class="tablewrap"><table class="dtable is-responsive"><thead><tr><th scope="col">${esc(t('i_col1'))}</th><th scope="col">${esc(t('i_col2'))}</th><th scope="col" class="num-col">${esc(t('i_col3'))}</th><th scope="col" class="num-col">${esc(t('i_col4'))}</th></tr></thead><tbody>${inv.map(x => `<tr class="row"><td class="c-main"><b style="font-weight:600"><bdi>${esc(x.who)}</bdi></b><span class="subline"><bdi dir="ltr">${V.dg(x.no)}</bdi></span></td><td class="c-status">${chip(x.status)}</td><td class="num-col c-meta">${money(x.amt)}</td><td class="num-col c-more">${V.dateShort(x.due)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  return `<div style="display:grid;gap:20px">${head}${st === 'error' ? V.banner() : ''}${V.kpiStrip(kpis)}${st === 'new' ? `<p class="t-note" style="margin-top:-8px">${esc(t(isM ? 'm_kdash' : 'i_kdash'))}</p>` : ''}<div class="card">${table}</div></div>`;
};

V.frame = () => {
  host.innerHTML = '<div id="root"></div>';
  portal.innerHTML = '<div class="toasts" id="toasts"></div><div class="tip" id="tip" role="tooltip"></div><div class="sr-only" id="live" aria-live="polite"></div>';
  V.on('retry', b => { b.disabled = true; api.retry(); });
};

/* ───────── Sample A: Command Center ───────── */
V.extend({
  en: {
    live: 'Live', notLive: 'Not live', a_on: 'Sarah answering · {n} calls today', a_off: 'Sarah isn’t answering yet', a_off2: 'Connect your phone line to go live.',
    a_wait1: '1 item is waiting for you', a_waitN: '{n} items are waiting for you', a_oldest: 'Oldest: {who}, {what}', a_open: 'Open queue',
    a_clear: 'You’re all caught up', a_clear_sub: 'Nothing is waiting. Sarah is handling new calls on her own.', a_review: 'Review yesterday’s calls',
    a_step: 'Setup · step {i} of {n}', a_k_calls: 'Calls today', a_k_jobs: 'Jobs booked today', a_k_emerg: 'Emergencies today', vsYest: 'vs this time yesterday',
    a_e_counters: 'Counters start with your first call.', a_e_counters_a: 'Make a test call', a_e_queue: 'When Sarah can’t decide something, like a price, it waits here for one tap.', a_e_queue_a: 'See how handoffs work',
    a_e_calls: 'Calls show up here the moment they end.', a_e_calls_a: 'View setup steps', a_keys: 'J / K move · Enter open · E done', a_swipe: 'Swipe right for done, left to dismiss', a_insights: 'Insights',
    cmdk: 'Search or jump', a_pal_ph: 'Search actions or jump to a page', a_pal_go: 'Go to {x}', a_pal_theme: 'Switch theme', a_pal_lang: 'Switch language', a_pal_state: 'Show {x} state', a_pal_none: 'No matches.', a_pal_calls: 'Open recent calls',
    w_hint: 'Keyboard: ⌘K or Ctrl K opens search.', a_title: 'Overview', sw_done: 'Done', sw_dismiss: 'Dismiss',
  },
  fa: {
    live: 'زنده', notLive: 'غیرفعال', a_on: 'سارا پاسخ می‌دهد · {n} تماس امروز', a_off: 'سارا هنوز پاسخ نمی‌دهد', a_off2: 'برای فعال‌شدن، خط تلفن را وصل کنید.',
    a_wait1: '۱ مورد منتظر شماست', a_waitN: '{n} مورد منتظر شماست', a_oldest: 'قدیمی‌ترین: {who}، {what}', a_open: 'باز کردن صف',
    a_clear: 'همه‌چیز رسیدگی شده', a_clear_sub: 'موردی در انتظار نیست. سارا خودش تماس‌های تازه را انجام می‌دهد.', a_review: 'مرور تماس‌های دیروز',
    a_step: 'راه‌اندازی · گام {i} از {n}', a_k_calls: 'تماس‌های امروز', a_k_jobs: 'کارهای رزروشده‌ی امروز', a_k_emerg: 'موارد اورژانسی امروز', vsYest: 'نسبت به همین ساعت دیروز',
    a_e_counters: 'شمارنده‌ها با اولین تماس شروع می‌شوند.', a_e_counters_a: 'یک تماس آزمایشی بگیرید', a_e_queue: 'وقتی سارا نمی‌تواند چیزی را تصمیم بگیرد، مثل قیمت، اینجا با یک ضربه منتظر شما می‌ماند.', a_e_queue_a: 'ببینید واگذاری چطور کار می‌کند',
    a_e_calls: 'تماس‌ها به‌محض پایان‌یافتن اینجا نشان داده می‌شوند.', a_e_calls_a: 'دیدن مراحل راه‌اندازی', a_keys: 'J / K حرکت · Enter باز کردن · E انجام شد', a_swipe: 'کشیدن به راست: انجام شد، به چپ: کنار گذاشتن', a_insights: 'تحلیل‌ها',
    cmdk: 'جست‌وجو یا رفتن به…', a_pal_ph: 'جست‌وجوی اقدام یا رفتن به یک صفحه', a_pal_go: 'رفتن به {x}', a_pal_theme: 'تغییر پوسته', a_pal_lang: 'تغییر زبان', a_pal_state: 'نمایش وضعیت {x}', a_pal_none: 'موردی پیدا نشد.', a_pal_calls: 'باز کردن تماس‌های اخیر',
    w_hint: 'صفحه‌کلید: ⌘K یا Ctrl K جست‌وجو را باز می‌کند.', a_title: 'نمای کلی', sw_done: 'انجام شد', sw_dismiss: 'کنار گذاشتن',
  },
});

(() => {
  const { t, esc, L, n } = V, $ = V.$, $$ = V.$$;
  V.calls.stack = true;
  let qFocus = null;

  const tabs = () => `<nav class="a-tabs" aria-label="${esc(t('brand'))}">${['overview', 'marketing', 'invoicing'].map(v => `<button type="button" data-action="go" data-view="${v}" ${V.S.view === v ? 'aria-current="page"' : ''}>${esc(t(v))}</button>`).join('')}</nav>`;
  const top = () => `<header class="a-top"><div><span class="a-brand">${esc(t('brand'))}</span><span class="a-biz">${esc(t('biz'))}</span></div><button class="a-search" type="button" data-action="palette" aria-label="${esc(t('cmdk'))}">${V.icon('search')}<span>${esc(t('cmdk'))}</span><span class="kbd" aria-hidden="true">⌘K</span></button></header>`;

  const today = () => V.data.calls.filter(c => c.date.toISOString().slice(0, 10) === V.data.todayKey);
  const status = st => {
    if (st === 'new') return `<div class="card a-status">${V.orb('offline', 40)}<div class="a-status__text">${esc(t('a_off'))}<div class="t-note">${esc(t('a_off2'))}</div></div><span class="live live--off">${esc(t('notLive'))}</span></div>`;
    if (!V.data.lineOk) return `<div class="card a-status">${V.orb('offline', 40)}<div class="a-status__text">${esc(t('a_line'))}</div><span class="live live--off">${esc(t('notLive'))}</span></div>`;
    return `<div class="card a-status">${V.orb('idle', 40)}<div class="a-status__text">${esc(t('a_on', { n: n(today().length) }))}</div><span class="live">${esc(t('live'))}</span></div>`;
  };
  const primary = st => {
    if (st === 'new') {
      const s = V.data.setup.find(x => !x.done), i = V.data.setup.indexOf(s) + 1;
      return `<section class="card card--lg a-primary" aria-labelledby="pri"><p class="t-eyebrow">${esc(t('a_step', { i: n(i), n: n(V.data.setup.length) }))}</p><h2 id="pri">${esc(L(s.title))}</h2><p class="t-note" style="max-inline-size:44ch">${esc(L(s.sub))}</p><button class="btn btn--primary btn--lg" type="button" data-action="go-toast" data-x="${esc(L(s.cta))}">${esc(L(s.cta))}${V.icon('right', 'mirror')}</button></section>`;
    }
    const q = V.queue.items('needs');
    if (!q.length) return `<section class="card card--lg a-primary" aria-labelledby="pri"><p class="t-eyebrow">${esc(t('sev_clear'))}</p><h2 id="pri">${esc(t('a_clear'))}</h2><p class="t-note" style="max-inline-size:44ch">${esc(t('a_clear_sub'))}</p><button class="btn btn--secondary" type="button" data-action="focus-calls">${esc(t('a_review'))}</button></section>`;
    const o = [...q].sort((a, b) => a.at - b.at)[0];
    return `<section class="card card--lg a-primary" aria-labelledby="pri"><p class="t-eyebrow">${esc(t('sev_needs'))}</p><h2 id="pri">${esc(q.length === 1 ? t('a_wait1') : t('a_waitN', { n: n(q.length) }))}</h2><p class="t-note" style="max-inline-size:44ch">${esc(t('a_oldest', { who: o.who, what: o.what }))}</p><button class="btn btn--primary btn--lg" type="button" data-action="open-queue">${esc(t('a_open'))}${V.icon('right', 'mirror')}</button></section>`;
  };
  const dabs = (cur, prev, good = true) => { const d = cur - prev, dir = d > 0 ? 'up' : d < 0 ? 'down' : 'flat'; return `<span class="delta ${dir === 'flat' || !good ? '' : dir === 'up' ? 'delta--up' : 'delta--down'}">${V.icon(dir)}<span>${V.sign(d)}${n(Math.abs(d))}</span><span class="t-muted">${esc(t('vsYest'))}</span></span>`; };
  const counters = st => {
    if (st === 'new') return `<div class="card a-counters-empty"><div class="empty"><p>${esc(t('a_e_counters'))}</p><button class="linkbtn" type="button" data-action="go-toast" data-x="${esc(t('a_e_counters_a'))}">${esc(t('a_e_counters_a'))}</button></div></div>`;
    const d = V.data, tc = today(), calls = tc.length, jobs = tc.filter(c => c.out === 'booked').length, em = tc.filter(c => c.urgent).length, y = d.yest;
    const cell = (k, v, dl, def) => `<div><div class="stat"><div class="stat__label">${esc(t(k))}${V.defn(def)}</div><div class="stat__value">${n(v)}</div>${dl}</div></div>`;
    return `<div class="card a-counters">${cell('a_k_calls', calls, dabs(calls, y.calls), 'def_calls')}${cell('a_k_jobs', jobs, dabs(jobs, y.jobs), 'def_booked')}${cell('a_k_emerg', em, dabs(em, y.emerg, false), 'def_emerg')}</div>`;
  };
  let queueLimit = 20;
  V.on('queue-more', () => { queueLimit += 20; V.rerender(); });
  const queue = st => {
    const items = V.queue.items();
    const head = `<div class="q-head"><h2 class="t-title" style="font-size:16px">${esc(t('q_title'))}${items.length ? ` <span class="t-muted" style="font-weight:500">${n(items.length)}</span>` : ''}</h2>${items.length ? `<span class="q-hint"><span class="keys">${esc(t('a_keys'))}</span><span class="touch">${esc(t('a_swipe'))}</span></span>` : ''}</div>`;
    if (st === 'new') return `<section>${head}<div class="card"><div class="empty"><p>${esc(t('a_e_queue'))}</p><button class="linkbtn" type="button" data-action="go-toast" data-x="${esc(t('a_e_queue_a'))}">${esc(t('a_e_queue_a'))}</button></div></div></section>`;
    if (!items.length) return `<section>${head}<div class="card"><div class="empty"><p>${esc(t('a_clear_sub'))}</p></div></div></section>`;
    return `<section>${head}<ul class="q-list" aria-label="${esc(t('q_title'))}">${items.slice(0, queueLimit).map((q, i) => `
      <li class="q-item" data-id="${q.id}"><div class="q-bg" aria-hidden="true"><span>${esc(t('sw_done'))}</span><span>${esc(t('sw_dismiss'))}</span></div>
      <div class="q-card"><button class="q-main" type="button" data-action="open-item" data-id="${q.id}" data-fk="q-${q.id}" tabindex="${i === 0 ? 0 : -1}">
        <span class="q-meta"><span class="chip ${q.urgent ? 'chip--danger' : 'chip--waiting'}">${esc(t(q.sev === 'needs' ? 'sev_needs' : 'sev_look'))}</span><span class="t-note">${esc(L(q.age))}</span></span>
        <b>${esc(L(q.title))}</b><span class="t-note">${esc(L(q.why))}</span></button></div></li>`).join('')}</ul>${items.length > queueLimit ? `<button class="linkbtn" type="button" data-action="queue-more" data-fk="queue-more">${api.lang === 'fa' ? 'نمایش بیشتر' : 'Show more'} (${n(items.length - queueLimit)})</button>` : ''}</section>`;
  };
  const insights = st => {
    if (st === 'new') return `<section><p class="a-section">${esc(t('rc_title'))}</p><div class="card"><div class="empty"><p>${esc(t('a_e_calls'))}</p><button class="linkbtn" type="button" data-action="go-toast" data-x="${esc(t('a_e_calls_a'))}">${esc(t('a_e_calls_a'))}</button></div></div></section>`;
    const B = o => `<section class="card" aria-label="${esc(o.title)}">${V.charts.block(o)}</section>`;
    return `<p class="a-section">${esc(t('a_insights'))}</p>${B({ kind: 'area', title: t('c_vol'), h: 200 })}${B({ kind: 'hourly', title: t('c_hourly'), h: 150 })}${B({ kind: 'heat', title: t('c_heat'), sub: '', h: 170 })}${B({ kind: 'donut', title: t('c_donut') })}<section class="card" id="calls-card">${V.calls.html()}</section>`;
  };
  const loading = () => `<div class="a-col" aria-busy="true">${top()}${V.sk(56, '100%', 12)}${V.sk(168, '100%', 12)}${V.sk(92, '100%', 12)}<div style="display:grid;gap:8px">${V.sk(76, '100%', 12)}${V.sk(76, '100%', 12)}${V.sk(76, '100%', 12)}</div></div>`;

  function render() {
    const S = V.S, st = S.state;
    
    let html;
    if (st === 'loading') html = loading();
    else if (S.view !== 'overview') html = `<div class="a-col">${top()}${tabs()}${V.inner(S.view)}</div>`;
    else html = `<div class="a-col">${top()}${tabs()}${st === 'error' ? V.banner() : ''}${status(st)}${primary(st)}${counters(st)}${queue(st)}${insights(st)}</div>`;
    $('#root').innerHTML = html;
    V.charts.mount($('#root'));
    if (qFocus !== null) { const items = $$('.q-main'); (items[Math.min(qFocus, items.length - 1)] || $('#pri'))?.focus(); qFocus = null; }
  }
  V.setRender(render);

  V.on('open-queue', () => { const f = $('.q-main'); if (f) { f.scrollIntoView({ behavior: V.reduced() ? 'auto' : 'smooth', block: 'center' }); f.focus({ preventScroll: true }); } });
  V.on('focus-calls', () => $('#calls-card')?.scrollIntoView({ behavior: V.reduced() ? 'auto' : 'smooth', block: 'start' }));

  /* J/K to move, E to finish the focused item */
  listen('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input,textarea,select') || $('.palette')) return;
    const items = $$('.q-main'); if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (e.key === 'j' || e.key === 'k') { e.preventDefault(); const nx = i < 0 ? (e.key === 'j' ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, i + (e.key === 'j' ? 1 : -1))); items.forEach((b, k) => (b.tabIndex = k === nx ? 0 : -1)); items[nx].focus(); }
    if (e.key === 'e' && i >= 0) { qFocus = i; V.queue.mark(items[i].dataset.id, 'done'); }
  });

  /* Swipe (touch/pen): right = done, left = dismiss. Keyboard and the panel offer the same actions. */
  let sw = null, lastSwipe = 0;
  listen('pointerdown', e => { const li = e.target.closest('.q-item'); if (!li || e.pointerType === 'mouse') return; sw = { li, card: li.querySelector('.q-card'), x: e.clientX, dx: 0, moved: false }; });
  listen('pointermove', e => { if (!sw) return; const dx = e.clientX - sw.x; if (Math.abs(dx) > 10) { sw.moved = true; sw.card.classList.add('is-drag'); } if (sw.moved) { sw.dx = dx; sw.card.style.transform = `translateX(${dx}px)`; } });
  const endSwipe = () => { if (!sw) return; const { card, li, dx, moved } = sw; sw = null; if (!moved) return; lastSwipe = Date.now(); card.classList.remove('is-drag');
    if (Math.abs(dx) > 90) { card.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`; setTimeout(() => V.queue.mark(li.dataset.id, dx > 0 ? 'done' : 'dismissed'), V.reduced() ? 0 : 180); } else card.style.transform = ''; };
  listen('pointerup', endSwipe); listen('pointercancel', endSwipe);
  listen('click', e => { if (Date.now() - lastSwipe < 350 && e.target.closest('.q-item')) { e.stopPropagation(); e.preventDefault(); } }, true);

  /* Command palette (⌘K / Ctrl K / "/") */
  let pal = null;
  function closePal() { if (!pal) return; pal.el.remove(); pal.scrim.remove(); host.inert = false; const b = pal.from; pal = null; b?.focus(); }
  function openPal(from) {
    if (pal) return closePal();
    const cmds = [
      { k: 'queue', label: t('a_open'), run: () => { V.set({ view: 'overview' }); setTimeout(() => V.$('.q-main')?.focus(), 30); } },
      { k: 'calls', label: t('a_pal_calls'), run: () => { V.set({ view: 'overview' }); setTimeout(() => $('#calls-card')?.scrollIntoView(), 30); } },
      ...['overview', 'marketing', 'invoicing'].map(v => ({ k: v, label: t('a_pal_go', { x: t(v) }), run: () => V.set({ view: v }) })),
      ...['calls', 'jobs'].map(v => ({ k: v, label: t('a_pal_go', { x: t(v) }), run: () => V.toast(t('not_in_mock', { x: t(v) })) })),
      { k: 'theme', label: t('a_pal_theme'), run: () => V.set({ theme: document.documentElement.getAttribute('data-theme') === 'dark' || (V.S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'light' : 'dark' }) },
      { k: 'lang', label: t('a_pal_lang'), run: () => V.set({ lang: V.S.lang === 'en' ? 'fa' : 'en' }) },
      ...['new', 'active', 'error', 'loading'].map(s => ({ k: 's' + s, label: t('a_pal_state', { x: t('s_' + s) }), run: () => V.set({ state: s }) })),
    ];
    const scrim = document.createElement('div'); scrim.className = 'scrim is-on'; scrim.style.zIndex = 69;
    const el = document.createElement('div'); el.className = 'palette'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('cmdk'));
    el.innerHTML = `<input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" autocomplete="off" placeholder="${esc(t('a_pal_ph'))}" aria-label="${esc(t('a_pal_ph'))}"><ul id="pal-list" role="listbox"></ul>`;
    portal.append(scrim, el); host.inert = true;
    pal = { el, scrim, from: from || document.activeElement, sel: 0, list: cmds };
    const input = el.querySelector('input'), ul = el.querySelector('ul');
    const paint = () => {
      const q = input.value.trim().toLowerCase(); pal.list = cmds.filter(c => c.label.toLowerCase().includes(q)); pal.sel = Math.min(pal.sel, Math.max(0, pal.list.length - 1));
      ul.innerHTML = pal.list.length ? pal.list.map((c, i) => `<li role="presentation"><button type="button" role="option" data-i="${i}" aria-selected="${i === pal.sel}">${esc(c.label)}</button></li>`).join('') : `<li class="t-note" style="padding:14px">${esc(t('a_pal_none'))}</li>`;
      input.setAttribute('aria-activedescendant', ''); ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    const run = i => { const c = pal.list[i]; if (!c) return; const from = pal.from; pal.from = null; closePal(); c.run(); if (from && from.isConnected && !c.k.startsWith('s')) from.focus?.(); };
    input.oninput = () => { pal.sel = 0; paint(); };
    el.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); closePal(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); pal.sel = Math.min(pal.list.length - 1, pal.sel + 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); pal.sel = Math.max(0, pal.sel - 1); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(pal.sel); }
      else if (e.key === 'Tab') e.preventDefault();
    };
    ul.onclick = e => { const b = e.target.closest('[data-i]'); if (b) run(+b.dataset.i); };
    scrim.onclick = closePal; paint(); input.focus();
  }
  V.on('palette', () => api.search());
  V.extend({ en: { biz: api.data.biz, a_line: 'Your phone line needs attention', err_src1: 'Calls', err_src1d: 'could not be loaded', err_src2: 'Your data is safe', err_src2d: 'try again', err_note: '' },
    fa: { biz: api.data.biz, a_line: 'خط تلفن نیاز به رسیدگی دارد', err_src1: 'تماس‌ها', err_src1d: 'بارگذاری نشد', err_src2: 'داده‌ها محفوظ‌اند', err_src2d: 'دوباره تلاش کنید', err_note: '' } });
  V.frame(); V.set({ lang: api.lang }, { quiet: true }); render();
  api.update = next => { V.data = api.data = next; V.S.state = next.state; V.set({ lang: api.lang }); };
})();


  V.S.state = api.data.state; V.rerender();
  return { update: d => api.update(d), destroy: () => { ac.abort(); host.innerHTML = ''; portal.innerHTML = ''; } };
}
