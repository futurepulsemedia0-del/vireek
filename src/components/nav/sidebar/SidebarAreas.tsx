import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';

export interface SidebarArea {
  id: string;
  title: string;
  icon: LucideIcon;
  home: string;
  current: boolean;
  pages: readonly { href: string; name: string; active: boolean; badge?: ReactNode }[];
  /** Shown on the area row while its pages are hidden. */
  badge?: ReactNode;
  /** Something needs attention: a dot on the icon. */
  alert?: boolean;
}

const ROW = 'focus-ring relative flex min-h-9 items-center gap-2.5 rounded-lg text-[13px] leading-5 transition-colors [@media(pointer:coarse)]:min-h-11';
const ON = 'bg-accent/10 font-medium text-text-primary';
const OFF = 'text-text-secondary hover:bg-bg-tertiary hover:text-text-primary';
const BAR = <span aria-hidden="true" className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-accent" />;

/** Up and Down move between rows. Tab keeps working as usual. */
export function arrowKeys(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('a[href], button')];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  stops[(at + (e.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length]?.focus();
}

/** The areas of the product. One is open at a time: the one you are in, unless you open another. */
export function SidebarAreas({ areas, rail, onNavigate }: { areas: readonly SidebarArea[]; rail?: boolean; onNavigate: () => void }) {
  const { t } = useTranslation('dashboard');
  const baseId = useId();
  const currentId = areas.find((a) => a.current)?.id ?? null;
  const [openId, setOpenId] = useState<string | null>(currentId);
  useEffect(() => setOpenId(currentId), [currentId]);

  return (
    <ul className="flex flex-col gap-0.5">
      {areas.map((area) => {
        const open = !rail && openId === area.id && area.pages.length > 1;
        const listId = `${baseId}-${area.id}`;
        // When the page itself is listed and visible, it carries the highlight instead of the area row.
        const strong = area.current && !(open && area.pages.some((p) => p.active));
        const toggleLabel = t(open ? 'nav.group.hide' : 'nav.group.show', {
          name: area.title,
          defaultValue: open ? 'Hide {{name}} pages' : 'Show {{name}} pages',
        });
        return (
          <li key={area.id}>
            <div className="flex items-center gap-0.5">
              <Link
                to={area.home}
                onClick={() => { setOpenId(area.id); onNavigate(); }}
                aria-current={area.current ? 'true' : undefined}
                aria-label={rail ? area.title : undefined}
                title={rail ? area.title : undefined}
                className={`${ROW} min-w-0 flex-1 ${rail ? 'justify-center' : 'px-2.5'} ${strong ? ON : OFF} ${area.current ? 'font-medium text-text-primary' : ''}`}
              >
                {strong && BAR}
                <span className="relative flex shrink-0">
                  <Icon icon={area.icon} size="sm" className={area.current ? 'text-accent' : 'text-text-muted'} />
                  {area.alert && <span aria-hidden="true" data-testid={`alert-${area.id}`} className="absolute -end-1 -top-1 h-2 w-2 rounded-full bg-accent" />}
                </span>
                {!rail && <span className="min-w-0 flex-1 truncate">{area.title}</span>}
                {!rail && !open && area.badge}
              </Link>
              {!rail && area.pages.length > 1 && (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? listId : undefined}
                  aria-label={toggleLabel}
                  onClick={() => setOpenId(open ? null : area.id)}
                  className="focus-ring flex h-9 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-bg-tertiary hover:text-text-primary [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                >
                  <Icon icon={ChevronRight} size="micro" className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
                </button>
              )}
            </div>
            {open && (
              <ul id={listId} className="my-0.5 ms-[1.1rem] flex flex-col gap-0.5 border-s border-border ps-2">
                {area.pages.map((page) => (
                  <li key={page.href}>
                    <Link to={page.href} onClick={onNavigate} aria-current={page.active ? 'page' : undefined} className={`${ROW} px-2.5 ${page.active ? ON : OFF}`}>
                      {page.active && BAR}
                      <span className="min-w-0 flex-1 truncate">{page.name}</span>
                      {page.badge}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
