import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check, Keyboard, X, type LucideIcon,
} from 'lucide-react';
import { RailIcon, type RailGlyph } from './railIcons';
import { openPalette } from '@/components/GlobalSearchPalette';
import { useLocations } from '@/lib/locationStore';
import { STATUS_LABELS } from '@/lib/locations';
import './quiet-rail.css';

export interface RailPage {
  href: string;
  name: string;
  active: boolean;
  count?: number;
}

export interface RailArea {
  id: string;
  title: string;
  icon: LucideIcon;
  home: string;
  current: boolean;
  pages: readonly RailPage[];
  count?: number;
}

export interface QuietRailProps {
  /** Icon-only desktop state. */
  collapsed: boolean;
  overview: RailPage | null;
  pinned: readonly RailPage[];
  areas: readonly RailArea[];
  workspaceName: string;
  canManageLocations: boolean;
  liveCallSince: string | null;
  isPinned: (href: string) => boolean;
  onTogglePin: (href: string) => void;
  onNavigate: () => void;
  onShortcuts: () => void;
  /** Omitted in the phone drawer, which has nothing to collapse. */
  onToggleCollapsed?: () => void;
  /** Set only in the phone drawer: draws the close button and switches to touch sizing. */
  onClose?: () => void;
  onAllFeatures?: () => void;
  askData: { label: string; icon: LucideIcon; open: () => void };
  simpleToggle?: { label: string; toggle: () => void };
  notifications: ReactNode;
  account: ReactNode;
  helpTools?: ReactNode;
}

const ICON = { size: 20, strokeWidth: 1.5, 'aria-hidden': true, className: 'qr-ic' } as const;
const AREA_GLYPHS: Record<string, RailGlyph> = {
  calls: 'phone', schedule: 'calendar', customers: 'users', money: 'dollar', reports: 'chart', marketing: 'megaphone',
  equipment: 'wrench', team: 'usercog', ai: 'orb', settings: 'settings', labs: 'flask',
};
const FLYOUT_TOP = 3;

/** Up/Down, Home/End and first letter move between rows. */
export function arrowKeys(e: KeyboardEvent<HTMLElement>) {
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('a.qr-item, button.qr-item')];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  if (at < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
  let next = -1;
  if (e.key === 'ArrowDown') next = (at + 1) % stops.length;
  else if (e.key === 'ArrowUp') next = (at - 1 + stops.length) % stops.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = stops.length - 1;
  else if (e.key.length === 1 && e.key.trim()) {
    const order = [...stops.slice(at + 1), ...stops.slice(0, at + 1)];
    const hit = order.find((el) => (el.textContent ?? '').trim().toLocaleLowerCase().startsWith(e.key.toLocaleLowerCase()));
    if (hit) next = stops.indexOf(hit);
  }
  if (next < 0) return;
  e.preventDefault();
  e.stopPropagation();
  stops[next]?.focus();
}

function Badge({ n }: { n?: number }) {
  return n ? <span className="qr-badge">{n > 9 ? '9+' : n}</span> : null;
}

function Timer({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000)) || 0;
  return <span aria-hidden="true" className="qr-time">{`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`}</span>;
}

interface PopState {
  key: string;
  anchor: HTMLElement;
}

/** A panel beside (or under) its trigger, kept inside the window. */
function Popover({ anchor, below, label, onClose, children, onPointerEnter, wide }: { onPointerEnter?: () => void; wide?: boolean; anchor: HTMLElement; below?: boolean; label: string; onClose: (restore: boolean) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, maxHeight: 400 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = anchor.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const width = el.offsetWidth;
    const height = Math.min(el.scrollHeight, window.innerHeight - 16);
    const side = rtl ? a.left - width - 8 : a.right + 8;
    const left = below ? (rtl ? a.right - width : a.left) : side;
    const top = below ? a.bottom + 4 : a.top;
    setPos({
      top: Math.max(8, Math.min(top, window.innerHeight - height - 8)),
      left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
      maxHeight: window.innerHeight - 16,
    });
  }, [anchor, below]);

  // Opened from the keyboard: move focus inside.
  useEffect(() => {
    if (anchor.matches(':focus-visible')) ref.current?.querySelector<HTMLElement>('.qr-item')?.focus();
  }, [anchor]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose(false);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose(true);
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div ref={ref} role="dialog" aria-label={label} className={`vk-rail-pop${wide ? ' is-wide' : ''}`} style={pos} onKeyDown={arrowKeys} onPointerEnter={onPointerEnter}>
      {children}
    </div>,
    document.body,
  );
}

function Tip({ el, text, kbd }: { el: HTMLElement; text: string; kbd?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (!tip) return;
    const a = el.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const left = rtl ? a.left - tip.offsetWidth - 8 : a.right + 8;
    tip.style.left = `${Math.max(8, Math.min(left, window.innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(8, a.top + (a.height - tip.offsetHeight) / 2)}px`;
  }, [el, text]);
  return createPortal(
    <div ref={ref} aria-hidden="true" className="vk-rail-tip">
      <span>{text}</span>
      {kbd && <kbd>{kbd}</kbd>}
    </div>,
    document.body,
  );
}

export function QuietRail(props: QuietRailProps) {
  const {
    collapsed, overview, pinned, areas, workspaceName, canManageLocations, liveCallSince, isPinned, onTogglePin,
    onNavigate, onShortcuts, onToggleCollapsed, onClose, onAllFeatures, askData, simpleToggle, notifications, account, helpTools,
  } = props;
  const { t } = useTranslation('dashboard');
  const isDrawer = !!onClose;
  const { pathname } = useLocation();
  const { status, locations, activeLocation, setActive, reload } = useLocations();
  const baseId = useId();
  const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

  const currentId = areas.find((a) => a.current)?.id ?? null;
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set(currentId ? [currentId] : []));
  useEffect(() => {
    if (currentId) setOpenIds((s) => (s.has(currentId) ? s : new Set(s).add(currentId)));
  }, [currentId]);
  const toggleArea = (id: string) =>
    setOpenIds((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const [pop, setPop] = useState<PopState | null>(null);
  useEffect(() => setPop(null), [pathname, collapsed]);
  const closePop = useCallback((restore: boolean) => {
    setPop((p) => {
      if (restore) p?.anchor.focus();
      return null;
    });
  }, []);
  const togglePop = (key: string, anchor: HTMLElement) => setPop((p) => (p?.key === key ? null : { key, anchor }));

  // Collapsed rail, mouse only: the flyout opens on hover (120ms) and closes 200ms after the pointer leaves.
  const hover = useRef(0);
  useEffect(() => () => window.clearTimeout(hover.current), []);
  const hoverOpen = (key: string, li: HTMLElement, pointer: string) => {
    if (!collapsed || pointer !== 'mouse') return;
    window.clearTimeout(hover.current);
    const anchor = li.querySelector('button');
    if (anchor) hover.current = window.setTimeout(() => setPop({ key, anchor }), 120);
  };
  const hoverClose = (key: string, pointer: string) => {
    if (!collapsed || pointer !== 'mouse') return;
    window.clearTimeout(hover.current);
    hover.current = window.setTimeout(() => setPop((p) => (p?.key === key ? null : p)), 200);
  };
  const exit = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!collapsed || !pop) return;
    const move = (e: PointerEvent) => {
      const from = exit.current;
      const panel = document.querySelector('.vk-rail-pop')?.getBoundingClientRect();
      if (!from || !panel || e.pointerType !== 'mouse') return;
      if (e.clientX >= panel.left && e.clientX <= panel.right && e.clientY >= panel.top && e.clientY <= panel.bottom) return;
      const edge = document.documentElement.dir === 'rtl' ? panel.right : panel.left;
      const side = (x1: number, y1: number, x2: number, y2: number) => (e.clientX - x2) * (y1 - y2) - (x1 - x2) * (e.clientY - y2);
      const d = [side(from.x, from.y, edge, panel.top), side(edge, panel.top, edge, panel.bottom), side(edge, panel.bottom, from.x, from.y)];
      if (d.some((v) => v < 0) && d.some((v) => v > 0)) return;
      window.clearTimeout(hover.current);
      hover.current = window.setTimeout(() => setPop(null), 200);
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, [collapsed, pop]);

  // Tooltip of the icon-only rail: 400ms delay, 150ms grace when moving to the next icon.
  const [tipAt, setTipAt] = useState<{ el: HTMLElement; text: string; kbd?: string } | null>(null);
  const tipTimer = useRef(0);
  const lastHide = useRef(0);
  const hideTip = useCallback(() => {
    window.clearTimeout(tipTimer.current);
    setTipAt((v) => {
      if (v) lastHide.current = Date.now();
      return null;
    });
  }, []);
  useEffect(() => hideTip, [hideTip]);
  useEffect(hideTip, [pathname, collapsed, pop, hideTip]);
  const showTip = (target: EventTarget) => {
    const el = (target as Element).closest<HTMLElement>('[data-tip]');
    hideTip();
    if (!el || el.getAttribute('aria-expanded') === 'true') return;
    const delay = Date.now() - lastHide.current < 150 ? 0 : 400;
    tipTimer.current = window.setTimeout(() => setTipAt({ el, text: el.dataset.tip ?? '', kbd: el.dataset.kbd }), delay);
  };

  // The list fades at an edge only while there is more to scroll that way.
  const navRef = useRef<HTMLElement>(null);
  const fade = useCallback(() => {
    const n = navRef.current;
    if (!n) return;
    n.classList.toggle('has-up', n.scrollTop > 2);
    n.classList.toggle('has-down', n.scrollTop + n.clientHeight < n.scrollHeight - 2);
  }, []);
  // One tab stop for the list (the current page), arrows move inside it.
  useLayoutEffect(() => {
    fade();
    const items = [...(navRef.current?.querySelectorAll<HTMLElement>('.qr-item') ?? [])];
    const stop = items.find((el) => el === document.activeElement) ?? items.find((el) => el.getAttribute('aria-current') === 'page') ?? items[0];
    items.forEach((el) => { el.tabIndex = el === stop ? 0 : -1; });
  });
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !navRef.current) return;
    const observer = new ResizeObserver(fade);
    observer.observe(navRef.current);
    return () => observer.disconnect();
  }, [fade]);

  // A short window can leave the current page below the fold: bring it into view after navigation.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const page = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
      // First the whole open group, then the page itself in case the group is taller than the list.
      page?.closest('.qr-tree')?.parentElement?.scrollIntoView?.({ block: 'nearest' });
      page?.scrollIntoView?.({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, currentId]);

  const settings = areas.find((a) => a.id === 'settings');
  const main = areas.filter((a) => a.id !== 'settings');
  const tip = (label: string, kbd?: string) => (collapsed ? { 'data-tip': label, 'data-kbd': kbd, 'aria-label': label } : {});

  const link = (page: RailPage, glyph?: RailGlyph) => (
      <Link to={page.href} onClick={onNavigate} aria-current={page.active ? 'page' : undefined} className="qr-item" {...tip(page.name)}>
        {glyph && <RailIcon name={glyph} />}
        <span className="qr-label">{page.name}</span>
        <Badge n={page.count} />
      </Link>
  );

  const pinButton = (page: RailPage) => {
    const on = isPinned(page.href);
    const label = on
      ? t('nav.pin.unpin', { name: page.name, defaultValue: 'Unpin {{name}} from shortcuts' })
      : t('nav.pin.pin', { name: page.name, defaultValue: 'Pin {{name}} to shortcuts' });
    return (
      <button type="button" className="qr-pin" aria-pressed={on} aria-label={label} title={label} onClick={() => onTogglePin(page.href)}>
        <RailIcon name="pin" size={18} />
      </button>
    );
  };

  const flyoutRow = (p: RailPage) => (
    <li key={p.href} className="qr-fly-row">
      <Link to={p.href} onClick={() => { closePop(false); onNavigate(); }} aria-current={p.active ? 'page' : undefined} className="qr-item">
        <span className="qr-label">{p.name}</span>
        <Badge n={p.count} />
      </Link>
      {pinButton(p)}
    </li>
  );

  const areaRow = (area: RailArea) => {
    const glyph = AREA_GLYPHS[area.id];
    const Fallback = area.icon;
    const open = !collapsed && openIds.has(area.id);
    const listId = `${baseId}-${area.id}`;
    const key = `area-${area.id}`;
    return (
      <li key={area.id} onPointerEnter={(e) => hoverOpen(key, e.currentTarget, e.pointerType)} onPointerLeave={(e) => { exit.current = { x: e.clientX, y: e.clientY }; hoverClose(key, e.pointerType); }}>
        <button
          type="button"
          className="qr-item"
          aria-current={area.current ? 'true' : undefined}
          aria-expanded={collapsed ? pop?.key === key : open}
          aria-controls={open ? listId : undefined}
          aria-haspopup={collapsed ? 'dialog' : undefined}
          onClick={(e) => {
            if (!collapsed) {
              // A group opened near the bottom would unfold out of sight: scroll its pages into view.
              const row = e.currentTarget.parentElement;
              if (!open) window.requestAnimationFrame(() => row?.scrollIntoView?.({ block: 'nearest' }));
              return toggleArea(area.id);
            }
            window.clearTimeout(hover.current);
            // detail 0 = keyboard: toggle. A mouse click keeps the hover-opened flyout open.
            if (e.detail === 0) togglePop(key, e.currentTarget);
            else setPop({ key, anchor: e.currentTarget });
          }}
          onKeyDown={(e) => {
            const rtl = document.documentElement.dir === 'rtl';
            const forward = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
            const back = e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
            if (!forward && !back) return;
            e.preventDefault();
            if (collapsed) { if (forward) setPop({ key, anchor: e.currentTarget }); }
            else if (forward !== open) {
              const row = e.currentTarget.parentElement;
              if (forward) window.requestAnimationFrame(() => row?.scrollIntoView?.({ block: 'nearest' }));
              toggleArea(area.id);
            }
          }}
          {...tip(area.title)}
        >
          {glyph ? <RailIcon name={glyph} /> : <Fallback {...ICON} />}
          <span className="qr-label">{area.title}</span>
          {!open && <Badge n={area.count} />}
          <RailIcon name="chevron" size={16} className="qr-chev" />
        </button>
        {open && (
          <ul id={listId} className="qr-tree">
            {area.pages.map((p) => (
              <li key={p.href} className="qr-row">
                {link(p)}
                {pinButton(p)}
              </li>
            ))}
          </ul>
        )}
        {collapsed && pop?.key === key && (
          <Popover anchor={pop.anchor} label={area.title} onClose={closePop} onPointerEnter={() => window.clearTimeout(hover.current)}>
            <h2 className="qr-pop-title">{area.title}</h2>
            <ul>{area.pages.slice(0, FLYOUT_TOP).map(flyoutRow)}</ul>
            {area.pages.length > FLYOUT_TOP && (
              <>
                <div className="qr-sep" />
                <h2 className="qr-pop-title">{t('nav.more', { defaultValue: 'More' })}</h2>
                <ul>{area.pages.slice(FLYOUT_TOP).map(flyoutRow)}</ul>
              </>
            )}
          </Popover>
        )}
      </li>
    );
  };

  const searchLabel = t('nav.search', { defaultValue: 'Search' });
  const helpLabel = t('nav.help', { defaultValue: 'Help' });
  const liveLabel = t('nav.live.title', { defaultValue: 'Live call' });
  const allLabel = t('nav.all.title', { defaultValue: 'All features' });
  const collapseLabel = collapsed
    ? t('nav.sidebar.expand', { defaultValue: 'Expand sidebar' })
    : t('nav.sidebar.collapse', { defaultValue: 'Collapse sidebar' });
  const AskIcon = askData.icon;
  const usable = locations.filter((l) => l.status !== 'archived');
  // Grouped by brand, unbranded last.
  const byBrand = [...new Set(usable.map((l) => l.brand_name ?? ''))]
    .sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map((brand) => ({ brand, items: usable.filter((l) => (l.brand_name ?? '') === brand) }));
  // With several locations the trigger names the one you are working in.
  const triggerName = usable.length > 1 && activeLocation ? activeLocation.name : workspaceName;

  return (
    <div
      className={`vk-rail${collapsed ? ' is-collapsed' : ''}${isDrawer ? ' is-drawer' : ''}`}
      onPointerOver={(e) => { if (e.pointerType === 'mouse') showTip(e.target); }}
      onPointerLeave={hideTip}
      onFocus={(e) => { if (e.target.matches(':focus-visible')) showTip(e.target); }}
      onBlur={hideTip}
      onKeyDown={(e) => { if (e.key === 'Escape') hideTip(); }}
    >
      <div className="qr-top">
        <div className="qr-head">
          <button type="button" className="qr-item" aria-haspopup="dialog" aria-expanded={pop?.key === 'ws'} onClick={(e) => togglePop('ws', e.currentTarget)} {...tip(triggerName)}>
            <RailIcon name="grid" />
            <span className="qr-label">{triggerName}</span>
            <RailIcon name="chevron" size={16} className="qr-chev" />
          </button>
          {onClose && (
            <button type="button" className="qr-close" aria-label={t('nav.closeMenu', { defaultValue: 'Close menu' })} onClick={onClose}>
              <X size={20} strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </div>
        <button type="button" className="qr-item" onClick={() => { if (isDrawer) onNavigate(); openPalette(); }} {...tip(searchLabel, isMac ? '⌘K' : 'Ctrl K')}>
          <RailIcon name="search" />
          <span className="qr-label">{searchLabel}</span>
          {!isDrawer && <kbd className="qr-kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>}
        </button>
        <button type="button" className="qr-item" data-tour="ask-data" onClick={() => { onNavigate(); askData.open(); }} {...tip(askData.label)}>
          <AskIcon {...ICON} />
          <span className="qr-label">{askData.label}</span>
        </button>
      </div>

      <nav ref={navRef} aria-label={t('nav.mainNavigation')} onKeyDown={arrowKeys} onScroll={fade} className="qr-nav">
        <ul>
          {overview && <li>{link(overview, 'dashboard')}</li>}
          {!collapsed && pinned.length > 0 && (
            <>
              <li role="presentation" className="qr-grp-row">
                <p className="qr-grp">{t('nav.pinned', { defaultValue: 'Pinned' })}</p>
                <Link to="/dashboard/navigation" onClick={onNavigate} className="qr-edit">{t('nav.shortcuts.edit', { defaultValue: 'Edit shortcuts' })}</Link>
              </li>
              {pinned.map((p) => (
                <li key={`pin-${p.href}`} className="qr-row">
                  {link({ ...p, active: false }, 'pin')}
                  {pinButton(p)}
                </li>
              ))}
            </>
          )}
          {main.map(areaRow)}
          {onAllFeatures && (
            <li>
              <button type="button" className="qr-item" aria-haspopup="dialog" onClick={onAllFeatures} {...tip(allLabel)}>
                <RailIcon name="grid" />
                <span className="qr-label">{allLabel}</span>
              </button>
            </li>
          )}
          {simpleToggle && !collapsed && (
            <li>
              <button type="button" className="qr-item" onClick={simpleToggle.toggle}>
                <span className="qr-label">{simpleToggle.label}</span>
              </button>
            </li>
          )}
        </ul>
        {settings && <ul className="qr-settings">{areaRow(settings)}</ul>}
      </nav>

      <div className="qr-foot">
        {liveCallSince && (
          <Link to="/dashboard/live-calls" onClick={onNavigate} className="qr-item qr-live" aria-label={liveLabel} data-tip={collapsed ? liveLabel : undefined}>
            <RailIcon name="orb" />
            {collapsed && <span aria-hidden="true" className="qr-dot" />}
            <span className="qr-label">{liveLabel}</span>
            <Timer since={liveCallSince} />
          </Link>
        )}
        <button type="button" className="qr-item" aria-haspopup="dialog" aria-expanded={pop?.key === 'help'} onClick={(e) => togglePop('help', e.currentTarget)} {...tip(helpLabel)}>
          <RailIcon name="help" />
          <span className="qr-label">{helpLabel}</span>
        </button>
        {notifications}
        {onToggleCollapsed && (
          <button type="button" className="qr-item" onClick={onToggleCollapsed} {...tip(collapseLabel, '[')}>
            <RailIcon name="panel" />
            <span className="qr-label">{collapseLabel}</span>
          </button>
        )}
        {account}
      </div>

      {pop?.key === 'ws' && (
        <Popover anchor={pop.anchor} below={!collapsed} label={workspaceName} onClose={closePop}>
          <h2 className="qr-pop-title">{t('nav.workspace', { defaultValue: 'Workspace' })}</h2>
          <div className="qr-item" aria-current="true">
            <RailIcon name="building" />
            <span className="qr-label">{workspaceName}</span>
            <Check size={16} aria-hidden />
          </div>
          {usable.length > 0 && <div className="qr-sep" />}
          {usable.length > 0 && <h2 className="qr-pop-title">{t('nav.location', { defaultValue: 'Location' })}</h2>}
          {(status === 'loading' || status === 'idle') && <p className="qr-hint" role="status">{t('nav.loadingLocations', { defaultValue: 'Loading locations…' })}</p>}
          {status === 'error' && locations.length === 0 && (
            <button type="button" className="qr-item qr-live" onClick={() => void reload()}>
              <span className="qr-label">{t('nav.locationsFailed', { defaultValue: 'Locations failed to load. Retry' })}</span>
            </button>
          )}
          {byBrand.map(({ brand, items }) => (
            <div key={brand || 'no-brand'}>
              {byBrand.length > 1 && <h3 className="qr-pop-title">{brand || t('nav.noBrand', { defaultValue: 'No brand' })}</h3>}
              {items.map((l) => {
                const note = [l.is_primary ? t('nav.primary', { defaultValue: 'Primary' }) : null, l.status !== 'active' ? STATUS_LABELS[l.status] : null].filter(Boolean).join(' · ');
                return (
                  <button key={l.id} type="button" className="qr-item" aria-current={l.id === activeLocation?.id ? 'true' : undefined} onClick={() => { void setActive(l.id); closePop(true); onNavigate(); }}>
                    <RailIcon name="pin" />
                    <span className="qr-label">{l.name}</span>
                    {note && <small className="qr-note">{note}</small>}
                    {l.id === activeLocation?.id && <Check size={16} aria-hidden />}
                  </button>
                );
              })}
            </div>
          ))}
          {canManageLocations ? (
            <Link to="/dashboard/settings/locations" onClick={() => { closePop(false); onNavigate(); }} className="qr-item">
              <RailIcon name="settings" />
              <span className="qr-label">{usable.length ? t('nav.manageLocations', { defaultValue: 'Manage locations' }) : t('nav.setUpLocations', { defaultValue: 'Set up locations' })}</span>
            </Link>
          ) : null}
        </Popover>
      )}
      {pop?.key === 'help' && (
        <Popover anchor={pop.anchor} label={helpLabel} onClose={closePop}>
          <h2 className="qr-pop-title">{helpLabel}</h2>
          {!isDrawer && (
            <>
              <p className="qr-hint"><span>{t('nav.sidebar.collapse', { defaultValue: 'Collapse sidebar' })}</span><kbd className="qr-kbd">[</kbd></p>
              <p className="qr-hint"><span>{searchLabel}</span><kbd className="qr-kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd></p>
              <div className="qr-sep" />
            </>
          )}
          <Link to="/dashboard/help/hub" onClick={() => { closePop(false); onNavigate(); }} className="qr-item">
            <RailIcon name="help" />
            <span className="qr-label">{t('nav.helpCenter', { defaultValue: 'Help center' })}</span>
          </Link>
          {!isDrawer && (
            <button type="button" className="qr-item" onClick={() => { closePop(false); onShortcuts(); }}>
              <Keyboard {...ICON} />
              <span className="qr-label">{t('nav.keyboardShortcuts', { defaultValue: 'Keyboard shortcuts' })}</span>
            </button>
          )}
          {helpTools && (
            <>
              <div className="qr-sep" />
              <div className="qr-tools">{helpTools}</div>
            </>
          )}
        </Popover>
      )}
      {collapsed && tipAt && <Tip {...tipAt} />}
    </div>
  );
}
