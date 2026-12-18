import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Bell, ChevronDown, MessageSquare, Mic, Phone } from 'lucide-react';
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
const STAGE_HEIGHT = 'h-[440px] sm:h-[520px]';

/** Phone tab: same footprint as the two cards, one obvious action. */
function CallPanel() {
  const { t } = useDemoT();
  return (
    <div
      className={`${STAGE_HEIGHT} flex flex-col items-center justify-center gap-5 rounded-overlay border border-border bg-bg-secondary px-6 text-center shadow-card dark:shadow-card-dark`}
    >
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent">
        <Phone size={26} aria-hidden="true" />
      </span>
      <p className="text-xs font-semibold uppercase tracking-widest text-text-secondary">{t('phone.label')}</p>
      <ButtonAnchor
        href={SARAH_PHONE}
        variant="ink"
        size="lg"
        onClick={() => trackHomeCta('demo_call', { source: 'live_demo' })}
      >
        <Phone size={18} aria-hidden="true" />
        <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
      </ButtonAnchor>
      <p className="max-w-xs text-sm text-text-secondary">{t('phone.hint')}</p>
      <p className="text-xs text-text-muted">{t('voice.aiNotice')}</p>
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
    <aside className="flex flex-col lg:col-span-2" aria-label={t('stage.owner.heading')}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="focus-ring flex min-h-touch w-full items-center justify-between gap-3 rounded-surface border border-border bg-bg-secondary px-4 text-start text-sm font-semibold text-text-primary transition-colors hover:border-accent/40 lg:hidden"
      >
        {t('stage.owner.toggle')}
        <ChevronDown size={18} aria-hidden="true" className={open ? 'rotate-180' : ''} />
      </button>

      <div
        id={panelId}
        className={`${open ? 'mt-3 flex' : 'hidden lg:flex'} flex-1 flex-col gap-4 rounded-surface border border-border bg-bg-secondary p-5 shadow-card dark:shadow-card-dark sm:p-6 lg:mt-0`}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-text-primary">{t('stage.owner.heading')}</h3>
          <span className="rounded-chip border border-border bg-bg-tertiary px-2 py-0.5 text-xs font-medium text-text-secondary">
            {t('stage.owner.example')}
          </span>
        </div>

        <div className="rounded-inset border border-border bg-bg-primary p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
              <Bell size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-text-primary">{t('stage.owner.notifTitle')}</p>
                <span className="rounded-chip bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                  {t('stage.owner.urgent')}
                </span>
              </div>
              <p className="mt-1 text-sm text-text-secondary">{t('stage.owner.issue')}</p>
            </div>
          </div>
        </div>

        <dl className="space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-text-secondary">{t('stage.owner.bookedLabel')}</dt>
            <dd className="font-semibold text-text-primary">{t('stage.owner.bookedValue')}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-text-secondary">{t('stage.owner.callerLabel')}</dt>
            <dd className="font-semibold text-text-primary">{t('stage.owner.callerValue')}</dd>
          </div>
        </dl>

        <div className="rounded-inset bg-bg-tertiary p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-text-secondary">{t('stage.owner.summaryLabel')}</p>
          <p className="mt-1.5 text-sm text-text-primary">{t('stage.owner.summary')}</p>
        </div>

        <p className="mt-auto text-xs text-text-muted">{t('stage.owner.note')}</p>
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

  // Manual activation: arrows only move focus. Activating "Voice" -> another tab ends a live call, so it must be deliberate.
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
    <section id={LIVE_DEMO_SECTION_ID} className="py-16 sm:py-24 md:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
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

        <div className="mt-8 grid gap-4 sm:mt-12 sm:gap-6 lg:grid-cols-5">
          <div className="min-w-0 lg:col-span-3">
            <div
              role="tablist"
              aria-label={t('stage.tabsLabel')}
              onKeyDown={onTabKeyDown}
              className="flex gap-1 rounded-surface border border-border bg-bg-tertiary p-1"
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
                    className={`focus-ring flex min-h-touch flex-1 items-center justify-center gap-2 rounded-control px-3 text-sm font-semibold transition-colors ${
                      selected ? 'bg-bg-secondary text-text-primary shadow-elevation-1' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {t(tab.labelKey)}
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

        <p className="mx-auto mt-6 max-w-2xl text-center text-xs text-text-secondary sm:text-sm">{t('footnote')}</p>
      </div>
    </section>
  );
}
