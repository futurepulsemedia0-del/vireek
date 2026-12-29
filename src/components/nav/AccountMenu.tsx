import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Accessibility,
  Activity,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Globe,
  Keyboard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Settings,
  Sparkles,
  User,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';
import { OverviewStyleSelect } from '@/components/OverviewStyleSelect';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { LANGUAGES, type LanguageCode } from '@/lib/i18n';
import { isBeta } from '@/i18n/locales.config';
import { useAccountMenuT } from '@/i18n/accountMenuNamespace';
import { useTranslation } from 'react-i18next';

/**
 * Account switcher at the foot of the dashboard sidebar (and inside the phone drawer).
 *
 * Pattern: disclosure (button + non-modal dialog), not role="menu", because the panel mixes links, a theme
 * radio group and a language listbox, which a menu role cannot contain.
 *
 * Keyboard contract
 * - The panel comes AFTER the trigger in the DOM (it is only positioned above it), so Tab order is logical.
 * - Opening moves focus to the first item. ArrowUp/ArrowDown move through every stop (wrapping), Home/End jump,
 *   typing a letter jumps to the next item starting with it. Left/Right keep working inside the theme control.
 * - Escape: from a sub view goes back one level (focus returns to the row that opened it), from the main view
 *   closes and returns focus to the trigger. Tab or a click outside closes without stealing focus.
 * - Sign out lives in a footer that never scrolls away, so it is reachable on short windows.
 */

type View = 'main' | 'language' | 'help';
type DrillId = 'language' | 'help';

export interface AccountMenuProps {
  /** Avatar-only trigger, for the collapsed sidebar. */
  compact?: boolean;
  /** Phone drawer: open as a sheet over the whole drawer instead of a popup squeezed above the trigger. */
  sheet?: boolean;
  email: string;
  displayName?: string;
  avatarUrl?: string;
  isOwner: boolean;
  /** Show "Billing & plan". Pass `permissions.can_view_billing` (owners always true). */
  canViewBilling?: boolean;
  /** Show "Team & invites". Pass `permissions.can_manage_team` (owners always true). */
  canManageTeam?: boolean;
  /** Called after any navigation, so the phone drawer can close itself. */
  onNavigate: () => void;
  onShortcuts: () => void;
  onAccessibility: () => void;
  onSignOut: () => void;
}

const ROW =
  'focus-ring flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 text-start text-[13px] text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:text-sm';

const STOP_SELECTOR = '[data-account-stop], [role="radio"][aria-checked="true"]';

/** First user-perceived character, upper-cased. Array.from keeps surrogate pairs and Persian/Arabic names intact. */
export function getInitial(name: string): string {
  return Array.from(name.trim())[0]?.toLocaleUpperCase() ?? 'V';
}

function listStops(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(STOP_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
  );
}

function Avatar({ src, initial, size }: { src?: string; initial: string; size: 'md' | 'lg' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const dim = size === 'lg' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-tertiary font-semibold text-text-primary ring-1 ring-border ${dim}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        initial
      )}
    </span>
  );
}

interface RowProps {
  id?: DrillId | string;
  icon: LucideIcon;
  label: string;
  to?: string;
  onClick?: () => void;
  trailing?: ReactNode;
  danger?: boolean;
}

function Row({ id, icon, label, to, onClick, trailing, danger }: RowProps) {
  const body = (
    <>
      <Icon icon={icon} size="sm" className={danger ? 'text-danger' : 'text-text-muted'} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </>
  );
  if (to) {
    return (
      <Link to={to} onClick={onClick} data-account-stop="" data-account-id={id} className={ROW}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} data-account-stop="" data-account-id={id} className={ROW}>
      {body}
    </button>
  );
}

const Chevron = () => <Icon icon={ChevronRight} size="micro" className="text-text-muted rtl:rotate-180" />;

export function AccountMenu({
  compact = false,
  sheet = false,
  email,
  displayName,
  avatarUrl,
  isOwner,
  canViewBilling = false,
  canManageTeam = false,
  onNavigate,
  onShortcuts,
  onAccessibility,
  onSignOut,
}: AccountMenuProps) {
  const { t } = useAccountMenuT();
  const { t: tDash } = useTranslation('dashboard');
  const { language, setLanguage } = useAccessibility();
  const reduceMotion = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('main');
  const [announcement, setAnnouncement] = useState('');

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<DrillId | null>(null);
  const typeahead = useRef<{ query: string; timer: number }>({ query: '', timer: 0 });

  const panelId = useId();
  const themeLabelId = `${panelId}-theme`;
  const viewTitleId = `${panelId}-title`;

  const name = displayName?.trim() || email || t('fallbackName', { defaultValue: 'Account' });
  const roleLabel = isOwner
    ? t('role.owner', { defaultValue: 'Owner' })
    : t('role.member', { defaultValue: 'Team member' });
  const currentLang = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

  const closeMenu = useCallback(() => setOpen(false), []);
  const goMain = useCallback(() => setView('main'), []);

  const openMenu = () => {
    setView('main');
    returnTo.current = null;
    setOpen(true);
  };

  const drill = (next: DrillId) => {
    returnTo.current = next;
    setView(next);
  };

  // Outside pointer + Escape. Escape steps back out of a sub view before it closes the menu.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      if (view !== 'main') {
        goMain();
      } else {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, view, goMain]);

  // Focus management: first item on open, selected language / first item in sub views, the originating row on return.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    let target: HTMLElement | null = null;
    if (view === 'main') {
      if (returnTo.current) {
        target = panel.querySelector<HTMLElement>(`[data-account-id="${returnTo.current}"]`);
        returnTo.current = null;
      }
      target = target ?? listStops(panel)[0] ?? null;
    } else if (view === 'language') {
      target =
        panel.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? listStops(panel)[1] ?? null;
    } else {
      target = listStops(panel)[1] ?? listStops(panel)[0] ?? null;
    }
    (target ?? panel).focus();
  }, [open, view]);

  useEffect(() => {
    const ta = typeahead.current;
    return () => window.clearTimeout(ta.timer);
  }, []);

  const onPanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const stops = listStops(panelRef.current);
    if (!stops.length) return;
    const target = e.target as HTMLElement;
    const onRadio = target.getAttribute('role') === 'radio';
    const index = stops.indexOf(target);
    let next = -1;

    if (e.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % stops.length;
    else if (e.key === 'ArrowUp') next = index < 0 ? stops.length - 1 : (index - 1 + stops.length) % stops.length;
    else if (e.key === 'Home' && !onRadio) next = 0;
    else if (e.key === 'End' && !onRadio) next = stops.length - 1;
    else if (e.key.length === 1 && e.key !== ' ' && !onRadio) {
      const ta = typeahead.current;
      window.clearTimeout(ta.timer);
      ta.query += e.key.toLocaleLowerCase();
      ta.timer = window.setTimeout(() => {
        ta.query = '';
      }, 600);
      const ordered = [...stops.slice(index + 1), ...stops.slice(0, index + 1)];
      const hit = ordered.find((el) => (el.textContent ?? '').trim().toLocaleLowerCase().startsWith(ta.query));
      if (hit) {
        e.preventDefault();
        hit.focus();
      }
      return;
    } else {
      return;
    }

    // Capture phase + stopPropagation: Up/Down must leave the theme control instead of changing the theme.
    e.preventDefault();
    e.stopPropagation();
    stops[next]?.focus();
  };

  const pickLanguage = (code: LanguageCode) => {
    setLanguage(code);
    const picked = LANGUAGES.find((l) => l.code === code);
    setAnnouncement(t('language.changed', { defaultValue: 'Language set to {{name}}', name: picked?.nativeName ?? code }));
    goMain();
  };

  const navClick = () => {
    closeMenu();
    onNavigate();
  };
  const run = (fn: () => void) => () => {
    closeMenu();
    fn();
  };

  const subHeader = (title: string) => (
    <div className="mb-1.5 flex items-center gap-1 border-b border-border pb-1.5">
      <button
        type="button"
        data-account-stop=""
        aria-label={t('back', { defaultValue: 'Back to account menu' })}
        onClick={goMain}
        className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary motion-reduce:transition-none [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
      >
        <Icon icon={ChevronLeft} size="sm" className="rtl:rotate-180" />
      </button>
      <h2 id={viewTitleId} className="text-[13px] font-medium text-text-primary [@media(pointer:coarse)]:text-sm">
        {title}
      </h2>
    </div>
  );

  return (
    <div
      ref={rootRef}
      // In sheet mode the panel is positioned against the drawer, not against this wrapper.
      className={sheet ? undefined : 'relative'}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        data-testid="account-menu-trigger"
        aria-label={compact ? name : undefined}
        title={compact ? name : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            openMenu();
          }
        }}
        className="focus-ring flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start transition-colors hover:bg-bg-tertiary motion-reduce:transition-none"
      >
        <Avatar src={avatarUrl} initial={getInitial(name)} size="md" />
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-4 text-text-primary">{name}</span>
              <span className="block truncate text-xs leading-4 text-text-muted">{roleLabel}</span>
            </span>
            <Icon
              icon={ChevronUp}
              size="micro"
              className={`text-text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            />
          </>
        )}
      </button>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <AnimatePresence>
        {open && sheet && (
          <motion.div
            key="scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.14 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 z-40 bg-overlay/40"
          />
        )}
        {open && (
          <motion.div
            key="panel"
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-modal="false"
            aria-label={t('dialogLabel', { defaultValue: 'Account' })}
            tabIndex={-1}
            data-testid="account-menu-panel"
            onKeyDownCapture={onPanelKeyDown}
            initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.14, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'bottom' }}
            className={`absolute z-50 flex flex-col overflow-hidden border border-border bg-bg-secondary shadow-elevation-3 outline-none ${
              sheet
                ? 'inset-x-0 bottom-0 max-h-full rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
                : `${compact ? 'start-0 w-64' : 'inset-x-0'} bottom-full mb-2 max-h-[min(36rem,calc(100dvh-5.5rem))] rounded-xl`
            }`}
          >
            {sheet && view === 'main' && (
              <button
                type="button"
                aria-label={tDash('nav.closeAccount', { defaultValue: 'Close account menu' })}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="focus-ring absolute end-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg-secondary text-text-primary active:bg-bg-tertiary"
              >
                <X size={20} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {view === 'main' && (
                <>
                  <div className={`flex items-center gap-3 px-2.5 pb-2.5 pt-1.5 ${sheet ? 'pe-14' : ''}`}>
                    <Avatar src={avatarUrl} initial={getInitial(name)} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text-primary">{name}</p>
                      {email && name !== email && (
                        <p className="truncate text-xs text-text-muted" title={email}>
                          {email}
                        </p>
                      )}
                      <span className="mt-1 inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                        {roleLabel}
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-border pt-1.5">
                    <Row to="/dashboard/account" onClick={navClick} icon={User} label={t('items.myAccount', { defaultValue: 'My account' })} />
                    <Row to="/dashboard/settings" onClick={navClick} icon={Settings} label={t('items.settings', { defaultValue: 'Settings' })} />
                    {canViewBilling && (
                      <Row to="/dashboard/billing" onClick={navClick} icon={CreditCard} label={t('items.billing', { defaultValue: 'Billing & plan' })} />
                    )}
                    {canManageTeam && (
                      <Row to="/dashboard/team" onClick={navClick} icon={UserPlus} label={t('items.team', { defaultValue: 'Team & invites' })} />
                    )}
                    <Row
                      to="/dashboard/navigation"
                      onClick={navClick}
                      icon={LayoutGrid}
                      label={t('items.navigationCenter', { defaultValue: 'Navigation center' })}
                    />
                  </div>

                  <div className="mt-1.5 border-t border-border pt-1.5">
                    <p id={themeLabelId} className="px-2.5 pb-1.5 text-xs text-text-muted">
                      {t('appearance', { defaultValue: 'Appearance' })}
                    </p>
                    <div className="px-1 pb-1.5">
                      <ThemeSegmentedControl labelledBy={themeLabelId} />
                    </div>
                    <OverviewStyleSelect />
                  </div>

                  <div className="mt-1.5 border-t border-border pt-1.5">
                    <Row
                      id="language"
                      onClick={() => drill('language')}
                      icon={Globe}
                      label={t('items.language', { defaultValue: 'Language' })}
                      trailing={
                        <span className="flex items-center gap-1.5 text-xs text-text-muted">
                          <span aria-hidden="true">{currentLang.flag}</span>
                          <span lang={currentLang.code}>{currentLang.nativeName}</span>
                          <Chevron />
                        </span>
                      }
                    />
                    <Row
                      onClick={run(onAccessibility)}
                      icon={Accessibility}
                      label={t('items.accessibility', { defaultValue: 'Accessibility' })}
                    />
                    <Row
                      id="help"
                      onClick={() => drill('help')}
                      icon={LifeBuoy}
                      label={t('items.help', { defaultValue: 'Help & resources' })}
                      trailing={<Chevron />}
                    />
                  </div>
                </>
              )}

              {view === 'language' && (
                <>
                  {subHeader(t('language.title', { defaultValue: 'Language' }))}
                  <div role="listbox" aria-labelledby={viewTitleId}>
                    {LANGUAGES.map((l) => {
                      const selected = l.code === language;
                      return (
                        <button
                          key={l.code}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          lang={l.code}
                          data-account-stop=""
                          onClick={() => pickLanguage(l.code)}
                          className={ROW}
                        >
                          <span aria-hidden="true" className="w-5 text-center">
                            {l.flag}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{l.nativeName}</span>
                          {isBeta(l.code) && (
                            <span className="rounded-full border border-border px-1.5 text-[11px] font-medium text-text-secondary">
                              {t('language.beta', { defaultValue: 'Beta' })}
                            </span>
                          )}
                          {selected && <Icon icon={Check} size="sm" className="text-accent" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {view === 'help' && (
                <>
                  {subHeader(t('help.title', { defaultValue: 'Help & resources' }))}
                  <Row to="/dashboard/help/hub" onClick={navClick} icon={BookOpen} label={t('items.helpCenter', { defaultValue: 'Help center' })} />
                  <Row
                    onClick={run(onShortcuts)}
                    icon={Keyboard}
                    label={t('items.shortcuts', { defaultValue: 'Keyboard shortcuts' })}
                    trailing={
                      <kbd className="rounded border border-border px-1.5 text-[11px] font-medium text-text-muted">?</kbd>
                    }
                  />
                  <Row to="/dashboard/whats-new" onClick={navClick} icon={Sparkles} label={t('items.whatsNew', { defaultValue: 'What’s new' })} />
                  <Row to="/status" onClick={navClick} icon={Activity} label={t('items.status', { defaultValue: 'System status' })} />
                </>
              )}
            </div>

            <div className="shrink-0 border-t border-border p-1.5">
              <Row onClick={run(onSignOut)} icon={LogOut} danger label={t('items.signOut', { defaultValue: 'Sign out' })} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
