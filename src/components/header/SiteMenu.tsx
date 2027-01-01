import { useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';
import { HeaderLogo } from '@/components/brand/HeaderLogo';
import { NAV_ITEMS, isInternalHref, type MegaPanel } from '@/lib/headerNav';
import { SARAH_PHONE } from '@/lib/site';
import './SiteMenu.css';
import './SiteMenu.dock.css';

const STORIES = [
  { tag: 'Emergency calls', title: 'When the AC dies at night, someone still picks up', image: 'emergency', href: '/features' },
  { tag: 'Call answering', title: 'Your hands stay on the job while Sarah takes the call', image: 'answering', href: '/platform' },
  { tag: 'Booking', title: 'From a ringing phone to a booked visit', image: 'booking', href: '/calculator' },
  { tag: 'Integrations', title: 'Connect Sarah to the tools you already run', image: 'integrations', href: '/integrations' },
  { tag: 'Mobile', title: 'Keep the front desk in your pocket', image: 'follow-up', href: '/download' },
] as const;

function SmartLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const { pathname } = useLocation();
  return isInternalHref(href) ? (
    <Link to={href} className={className} aria-current={pathname === href ? 'page' : undefined}>{children}</Link>
  ) : (
    <a href={href} className={className}>{children}</a>
  );
}

function Fold({ label, variant, open, onToggle, children }: { label: string; variant: 'big' | 'small'; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <li>
      <button type="button" className={`vm-row vm-row--${variant}`} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        {label}
        <ChevronDown className="vm-chev" size={variant === 'big' ? 20 : 16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <div id={id} className="vm-fold">
        <div>{children}</div>
      </div>
    </li>
  );
}

function PanelLinks({ panel }: { panel: MegaPanel }) {
  return (
    <div className="vm-links">
      {panel.groups.map((g) => (
        <section key={g.title}>
          <h4>{g.title}</h4>
          {g.links.map((l) => (
            <SmartLink key={`${l.href}-${l.label}`} href={l.href}>{l.label}</SmartLink>
          ))}
        </section>
      ))}
      <section>
        <SmartLink href={panel.overview.href}>{panel.overview.label}</SmartLink>
      </section>
    </div>
  );
}

function Stories() {
  const track = useRef<HTMLUListElement>(null);
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const last = STORIES.length - 1;

  const go = (next: number) => {
    const el = track.current;
    const card = el?.children[next] as HTMLElement | undefined;
    setIndex(next);
    card?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
  };

  const sync = () => {
    const el = track.current;
    const first = el?.children[0] as HTMLElement | undefined;
    const second = el?.children[1] as HTMLElement | undefined;
    if (!el || !first || !second) return;
    const step = Math.abs(second.offsetLeft - first.offsetLeft);
    if (!step) return;
    const x = Math.abs(el.scrollLeft);
    const atEnd = x >= el.scrollWidth - el.clientWidth - 2;
    setIndex(atEnd ? last : Math.min(last, Math.round(x / step)));
  };

  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="vm-stories">
      <ul ref={track} onScroll={sync}>
        {STORIES.map((s) => (
          <li key={s.image}>
            <Link to={s.href} className="vm-story">
              <span className="vm-tag">{s.tag}</span>
              <span className="vm-art"><img src={`/images/home-stack/${s.image}.webp`} alt="" loading="lazy" decoding="async" /></span>
              <span className="vm-title">{s.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="vm-pager">
        <button type="button" aria-label="Previous story" disabled={index === 0} onClick={() => go(index - 1)}>
          <ArrowLeft size={16} className="rtl:-scale-x-100" aria-hidden="true" />
        </button>
        <span aria-live="polite">{pad(index + 1)} / {pad(STORIES.length)}</span>
        <button type="button" aria-label="Next story" disabled={index === last} onClick={() => go(index + 1)}>
          <ArrowRight size={16} className="rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface SiteMenuProps {
  signedIn: boolean;
  onClose: () => void;
  onNavigate: () => void;
}

export function SiteMenu({ signedIn, onClose, onNavigate }: SiteMenuProps) {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((v) => (v === id ? null : id));
  const main = NAV_ITEMS.filter((i) => i.id !== 'resources');
  const extra = NAV_ITEMS.find((i) => i.id === 'resources')?.panel;

  const onClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) onNavigate();
  };

  return (
    <motion.div
      className="vm"
      onClick={onClick}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.3 }}
    >
      <div className="vm-top">
        <Link to="/" className="vm-logo" aria-label="Vireek home"><HeaderLogo compact /></Link>
        <button type="button" className="vm-close" onClick={onClose} aria-label={t('menu.close')}>
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="vm-body">
      <nav className="vm-nav" aria-label={t('nav.ariaMain')}>
        <ul className="vm-big">
          <li><SmartLink href="/" className="vm-row vm-row--big">{t('nav.home', 'Home')}</SmartLink></li>
          {main.map((item) =>
            item.panel ? (
              <Fold key={item.id} variant="big" label={t(item.labelKey)} open={open === item.id} onToggle={() => toggle(item.id)}>
                <PanelLinks panel={item.panel} />
              </Fold>
            ) : (
              <li key={item.id}><SmartLink href={item.href} className="vm-row vm-row--big">{t(item.labelKey)}</SmartLink></li>
            ),
          )}
        </ul>
      </nav>

      <Stories />

      <div className="vm-more">
        <ul>
          {extra?.groups.map((g) => (
            <Fold key={g.title} variant="small" label={g.title} open={open === g.title} onToggle={() => toggle(g.title)}>
              <div className="vm-links">
                <section>
                  {g.links.map((l) => (
                    <SmartLink key={l.href} href={l.href}>{l.label}</SmartLink>
                  ))}
                </section>
              </div>
            </Fold>
          ))}
        </ul>
        <div className="vm-theme">
          <p id="drawer-theme-label">{t('nav.appearance', { defaultValue: 'Appearance' })}</p>
          <ThemeSegmentedControl labelledBy="drawer-theme-label" layout="inline" />
        </div>
        <div className="vm-also">
          <a href={SARAH_PHONE}>{t('cta.talkToSarah')}</a>
          <Link to="/download">Download app</Link>
        </div>
      </div>
      </div>

      <div className="vm-dock">
        {signedIn ? (
          <Link to="/dashboard" className="vm-main">Dashboard</Link>
        ) : (
          <>
            <Link to="/signup" className="vm-main">{t('cta.startFreeTrial')}</Link>
            <Link to="/login">{t('cta.login')}</Link>
          </>
        )}
      </div>
    </motion.div>
  );
}
