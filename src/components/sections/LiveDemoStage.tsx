import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Bell, CalendarCheck, ChevronDown, MessageSquare, Mic, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { DemoChatCard } from '@/components/demo/DemoChatCard';
import { VoiceDemoCard } from '@/components/demo/VoiceDemoCard';
import { useDemoT } from '@/i18n/demoNamespace';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { SARAH_PHONE_DISPLAY, TRIAL } from '@/lib/homeContent';
import { EASE, eyebrowClass, sectionHeadingClass, viewport } from '@/lib/motion';
import { LIVE_DEMO_SECTION_ID, SARAH_PHONE } from '@/lib/site';

type TabId = 'voice' | 'call' | 'type';

const TABS = [
  { id: 'voice', icon: Mic, labelKey: 'stage.tabs.voice' },
  { id: 'call', icon: Phone, labelKey: 'stage.tabs.call' },
  { id: 'type', icon: MessageSquare, labelKey: 'stage.tabs.type' },
] as const satisfies ReadonlyArray<{ id: TabId; icon: typeof Mic; labelKey: string }>;

// ds-allow: must equal the fixed height of VoiceDemoCard and DemoChatCard so the stage never jumps between tabs
const STAGE_HEIGHT = 'h-[520px] max-h-[calc(100svh-7rem)] min-h-[440px] sm:h-[560px]';

/** Phone tab: same footprint as the two cards, one obvious action. */
function CallPanel() {
  const { t } = useDemoT();
  return (
    <div
      className={`${STAGE_HEIGHT} relative flex flex-col items-center justify-center gap-5 overflow-hidden rounded-overlay border border-border bg-bg-secondary px-5 text-center shadow-card dark:shadow-card-dark sm:px-8`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
      <span className="relative flex h-24 w-24 items-center justify-center">
        <span className="absolute inset-0 rounded-full border border-accent/20" />
        <span className="absolute inset-3 rounded-full border border-accent/30" />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-glow-accent">
          <Phone size={24} aria-hidden="true" />
        </span>
      </span>
      <p className="relative text-xs font-semibold uppercase tracking-[0.18em] text-text-secondary">{t('phone.label')}</p>
      <ButtonAnchor
        href={SARAH_PHONE}
        variant="ink"
        size="lg"
        className="relative w-full max-w-xs justify-center"
        onClick={() => trackHomeCta('demo_call', { source: 'live_demo' })}
      >
        <Phone size={18} aria-hidden="true" />
        <span dir="ltr" className="tabular-nums">{SARAH_PHONE_DISPLAY}</span>
      </ButtonAnchor>
      <p className="relative max-w-xs text-sm text-text-secondary">{t('phone.hint')}</p>
      <p className="relative inline-flex items-center gap-1.5 rounded-full border border-border bg-bg-tertiary px-3 py-1.5 text-[0.6875rem] text-text-muted">
        <ShieldCheck size={13} aria-hidden="true" className="shrink-0 text-success" />
        {t('voice.aiNotice')}
      </p>
    </div>
  );
}

/**
 * Static, clearly-labelled illustration of what the owner receives. It is NOT generated from the visitor's
 * session, so it must keep the "Example" badge and the note at the bottom.
 */
function OwnerPreview() {
  const { t } = useDemoT();
  const panelId = useId();
  const [open, setOpen] = useState(false);

  return (
    <aside className="flex min-w-0 flex-col lg:col-span-2" aria-label={t('stage.owner.heading')}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="focus-ring flex min-h-touch w-full items-center justify-between gap-3 rounded-surface border border-border bg-bg-secondary px-4 py-2.5 text-start text-sm font-semibold text-text-primary transition-colors hover:border-accent/40 lg:hidden"
      >
        <span className="min-w-0">{t('stage.owner.toggle')}</span>
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <div
        id={panelId}
        className={`${open ? 'mt-3 flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col gap-4 rounded-surface border border-border bg-bg-secondary p-4 shadow-card dark:shadow-card-dark sm:p-6 lg:mt-0`}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 text-sm font-semibold text-text-primary">{t('stage.owner.heading')}</h3>
          <span className="shrink-0 rounded-chip border border-border bg-bg-tertiary px-2 py-0.5 text-xs font-medium text-text-secondary">
            {t('stage.owner.example')}
          </span>
        </div>

        <div className="rounded-inset border border-border bg-bg-primary p-3.5 sm:p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
              <Bell size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <p className="min-w-0 text-sm font-semibold text-text-primary">{t('stage.owner.notifTitle')}</p>
                <span className="shrink-0 rounded-chip bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">{t('stage.owner.urgent')}</span>
              </div>
              <p className="mt-1 break-words text-sm text-text-secondary">{t('stage.owner.issue')}</p>
            </div>
          </div>
        </div>

        <dl className="divide-y divide-border rounded-inset border border-border text-sm">
          <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
            <dt className="flex items-center gap-2 text-text-secondary">
              <CalendarCheck size={15} aria-hidden="true" className="shrink-0" />
              {t('stage.owner.bookedLabel')}
            </dt>
            <dd className="text-end font-semibold text-text-primary">{t('stage.owner.bookedValue')}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
            <dt className="flex items-center gap-2 text-text-secondary">
              <UserRound size={15} aria-hidden="true" className="shrink-0" />
              {t('stage.owner.callerLabel')}
            </dt>
            <dd dir="ltr" className="text-end font-semibold text-text-primary">{t('stage.owner.callerValue')}</dd>
          </div>
        </dl>

        <div className="rounded-inset bg-bg-tertiary p-3.5 sm:p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-text-secondary">{t('stage.owner.summaryLabel')}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-text-primary">{t('stage.owner.summary')}</p>
        </div>

        <p className="mt-auto text-xs leading-relaxed text-text-muted">{t('stage.owner.note')}</p>
      </div>
    </aside>
  );
}

export function LiveDemoStage() {
  const { t } = useDemoT();
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState<TabId>('voice');
  const [chatVisited, setChatVisited] = useState(false);
  const uid = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabId = (id: TabId) => `${uid}-tab-${id}`;
  const panelId = (id: TabId) => `${uid}-panel-${id}`;

  function select(id: TabId) {
    if (id === active) return;
    setActive(id);
    if (id === 'type') setChatVisited(true);
    trackHomeCta('demo_tab', { target: id, source: 'live_demo' });
  }

  // Manual activation: arrows only move focus. Leaving "Voice" ends a live call, so it must be deliberate.
  function onTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const current = tabRefs.current.findIndex((el) => el === document.activeElement);
    if (current < 0) return;
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const step = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    let next = current;
    if (step !== 0) next = (current + step + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    tabRefs.current[next]?.focus();
  }

  return (
    <section id={LIVE_DEMO_SECTION_ID} className="overflow-x-clip py-14 sm:py-24 md:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={viewport}
          transition={{ duration: 0.5, ease: EASE }}
          className="max-w-3xl"
        >
          <p className={eyebrowClass()}>{t('eyebrow')}</p>
          <h2 className={sectionHeadingClass()}>{t('heading')}</h2>
        </motion.div>

        <div className="mt-7 grid gap-4 sm:mt-12 sm:gap-6 lg:grid-cols-5">
          <div className="min-w-0 lg:col-span-3">
            <div
              role="tablist"
              aria-label={t('stage.tabsLabel')}
              onKeyDown={onTabKeyDown}
              className="grid grid-cols-3 gap-1 rounded-surface border border-border bg-bg-tertiary p-1"
            >
              {TABS.map((tab, i) => {
                const selected = tab.id === active;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[i] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId(tab.id)}
                    aria-selected={selected}
                    aria-controls={panelId(tab.id)}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => select(tab.id)}
                    className={`focus-ring flex min-h-touch min-w-0 flex-col items-center justify-center gap-0.5 rounded-control px-1.5 py-1.5 text-xs font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                      selected ? 'bg-bg-secondary text-text-primary shadow-elevation-1' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" className={`shrink-0 ${selected ? 'text-accent' : ''}`} />
                    <span className="max-w-full truncate">{t(tab.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3">
              <div role="tabpanel" id={panelId('voice')} aria-labelledby={tabId('voice')} hidden={active !== 'voice'}>
                {active === 'voice' && <VoiceDemoCard />}
              </div>
              <div role="tabpanel" id={panelId('call')} aria-labelledby={tabId('call')} hidden={active !== 'call'}>
                {active === 'call' && <CallPanel />}
              </div>
              <div role="tabpanel" id={panelId('type')} aria-labelledby={tabId('type')} hidden={active !== 'type'}>
                {chatVisited && <DemoChatCard />}
              </div>
            </div>
          </div>

          <OwnerPreview />
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 text-center sm:mt-10">
          <ButtonLink
            to="/signup"
            size="lg"
            className="w-full sm:w-auto"
            onClick={() => trackHomeCta('demo_primary', { source: 'live_demo' })}
          >
            {t('voice.startTrial')}
            <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
          </ButtonLink>
          <p className="text-sm text-text-secondary">{TRIAL.short}</p>
        </div>

        <p className="mx-auto mt-6 max-w-2xl text-center text-xs leading-relaxed text-text-secondary sm:text-sm">{t('footnote')}</p>
      </div>
    </section>
  );
}
