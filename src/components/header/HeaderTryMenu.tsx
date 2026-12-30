import { useEffect, useId, useRef, useState, type FocusEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';

const ITEMS = [
  { to: '/login', label: 'cta.login' },
  { to: '/signup', label: 'tryMenu.signup' },
  { to: '/demo', label: 'tryMenu.demo' },
] as const;

const ROW =
  'focus-ring flex h-[32px] items-center px-[26px] text-[14px] leading-none text-text-primary transition-colors duration-150 hover:bg-bg-tertiary active:bg-bg-tertiary';

/**
 * "Try Vireek" pill and dropdown for the phone and tablet header.
 * A disclosure of ordinary links (not an ARIA menu), so Tab and screen readers work as usual.
 */
export function HeaderTryMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Close on navigation.
  useEffect(() => {
    onOpenChange(false);
  }, [pathname, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onOpenChange(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  // Tabbing past the last link closes the panel.
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) onOpenChange(false);
  };

  return (
    <div ref={rootRef} onBlur={onBlur} className="relative flex">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onOpenChange(!open)}
        className={`focus-ring relative flex h-[28px] min-h-0 items-center gap-[6px] whitespace-nowrap rounded-full border ps-[15px] pe-[13px] text-[14px] leading-none transition-[transform,background-color,border-color,color] duration-150 after:absolute after:inset-x-0 after:-inset-y-[8px] after:content-[''] active:scale-95 motion-reduce:transition-none ${
          open ? 'border-text-primary bg-text-primary text-bg-primary' : 'border-border bg-bg-tertiary text-text-primary hover:border-text-muted'
        }`}
      >
        {t('tryMenu.button')}
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          aria-hidden="true"
          className={`transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Starts 8px before the pill and ends at the menu button's far edge. */}
      <div
        id={panelId}
        hidden={!open}
        className="absolute -start-[8px] top-[36px] w-[161px] overflow-hidden rounded-[14px] border border-border bg-white py-[7px] text-start shadow-elevation-2 dark:bg-bg-secondary"
      >
        <ul>
          {ITEMS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} onClick={() => onOpenChange(false)} className={ROW}>
                {t(item.label)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
