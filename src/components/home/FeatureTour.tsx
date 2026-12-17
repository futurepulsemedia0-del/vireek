import {
  useCallback, useEffect, useId, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode,
} from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, CalendarCheck, Camera, Check, ClipboardList, Columns3, MessageCircle, MessageSquare, Moon,
  Pause, Phone, Play, Plug, Route, ShieldCheck, Tag, ThumbsUp, Thermometer, TriangleAlert, Wrench, type LucideIcon,
} from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { useMotionLoop } from '@/hooks/useMotionLoop';
import { useHomeT } from '@/i18n/homeNamespace';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { isMotionReduced, scrollBehavior, subscribeMotion } from '@/lib/motionPolicy';
import { container, eyebrow, sectionY } from './sectionStyles';
import './featureTour.css';

/* ------------------------------------------------------------------ */
/*  Product tour: one wide card and a receding stack of narrower ones. */
/*  Same pattern as Stripe's "What's happening": the open card sits at  */
/*  the start of the row, the next cards shrink away to the end, the    */
/*  previous card slides out at the start. The row loops forever.       */
/*                                                                      */
/*  Copy lives in locales/en/home.json under `tour`.                    */
/*  Photos: drop public/images/spotlight/<key>.webp (key = TOUR_KEYS)   */
/*  that card's artwork. A missing file is skipped without any error.   */
/*  Every screen in the cards is an illustration with made-up data and  */
/*  says so. Claims are limited to what the repo supports               */
/*  (see homeContent.ts).                                               */
/* ------------------------------------------------------------------ */

export const TOUR_KEYS = ['call', 'night', 'intake', 'book', 'sms', 'urgent', 'wx', 'board', 'disp', 'photo', 'approve', 'int', 'dm', 'trades', 'proof', 'secure', 'plans'] as const;
export type TourKey = (typeof TOUR_KEYS)[number];
export const TOUR_TRADES = ['hvac', 'plumbing', 'electrical', 'roofing'] as const;
export type TourTrade = (typeof TOUR_TRADES)[number];
/** Seconds per card the visitor can choose. The first one is the default. */
export const TOUR_SECONDS = [3, 2, 5] as const;
type Tone = 'cta' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'inverse';

interface TourItem { key: TourKey; icon: LucideIcon; tone: Tone; href: string }

/** Every href is a route that exists in src/App.tsx. */
export const TOUR_ITEMS: readonly TourItem[] = [
  { key: 'call', icon: Phone, tone: 'cta', href: '/features' },
  { key: 'night', icon: Moon, tone: 'inverse', href: '/features' },
  { key: 'intake', icon: ClipboardList, tone: 'info', href: '/features/lead-qualification' },
  { key: 'book', icon: CalendarCheck, tone: 'warning', href: '/features' },
  { key: 'sms', icon: MessageSquare, tone: 'success', href: '/features/sms-text-back' },
  { key: 'urgent', icon: TriangleAlert, tone: 'danger', href: '/features/live-escalation' },
  { key: 'wx', icon: Thermometer, tone: 'info', href: '/features' },
  { key: 'board', icon: Columns3, tone: 'cta', href: '/demo' },
  { key: 'disp', icon: Route, tone: 'neutral', href: '/demo' },
  { key: 'photo', icon: Camera, tone: 'warning', href: '/features' },
  { key: 'approve', icon: ThumbsUp, tone: 'success', href: '/features' },
  { key: 'int', icon: Plug, tone: 'neutral', href: '/integrations' },
  { key: 'dm', icon: MessageCircle, tone: 'success', href: '/features/whatsapp-instagram-dm' },
  { key: 'trades', icon: Wrench, tone: 'warning', href: '/industries' },
  { key: 'proof', icon: BookOpen, tone: 'neutral', href: '/case-studies' },
  { key: 'secure', icon: ShieldCheck, tone: 'inverse', href: '/security' },
  { key: 'plans', icon: Tag, tone: 'cta', href: '/pricing' },
];

/* ---------------------------- layout maths ---------------------------- */

const OPEN_RATIO = 0.64; //  share of the row the open card takes on desktop
const OPEN_MIN = 520; //     the open card never gets narrower than this on desktop (the screens inside need it)
const SHRINK = 0.5; //       every card in the stack is this much of the one before it
const SIDE_MIN = 12; //      narrowest card that is still worth drawing
const SIDE_MAX = 6; //       most cards drawn after the open one

export interface TourLayout {
  /** Width in px of every card, in TOUR_ITEMS order. */
  widths: number[];
  /** Distance in px from the start edge of the row to the start edge of every card. */
  offsets: number[];
  /** True for cards parked outside the row (they slide in and out, but are never seen standing still). */
  hidden: boolean[];
  gap: number;
  scale: number;
  mobile: boolean;
}

/**
 * Position of every card. The open card is at the start of the row; the cards that follow it (in a loop) shrink by
 * `SHRINK` each and fill the rest of the row exactly. The card before the open one waits just outside the start edge,
 * the others wait outside the end edge, so moving one step is always a slide of the whole stack.
 */
export function computeTourLayout(width: number, height: number, count: number, active: number): TourLayout {
  const mobile = width < 640;
  const gap = mobile ? 8 : 16;
  const maxSides = Math.min(SIDE_MAX, Math.max(0, count - 1));

  const room = width - 72; // always leave at least this much for the stack
  let open = mobile ? room : Math.min(room, Math.max(OPEN_MIN, width * OPEN_RATIO));
  if (open < (mobile ? 200 : 360)) open = width; // too narrow for a stack: the open card takes the whole row
  let sides: number[] = [];
  for (let n = maxSides; n >= 1 && !sides.length; n--) {
    const left = width - open - n * gap;
    const base = (left * (1 - SHRINK)) / (1 - SHRINK ** n);
    if (base * SHRINK ** (n - 1) >= SIDE_MIN) sides = Array.from({ length: n }, (_, i) => Math.round(base * SHRINK ** i));
  }
  open = sides.length ? width - sides.reduce((a, b) => a + b, 0) - gap * sides.length : width; // whole pixels, exact fit
  const n = sides.length;

  const widths = new Array<number>(count).fill(0);
  const offsets = new Array<number>(count).fill(0);
  const hidden = new Array<boolean>(count).fill(false);
  const first = sides[0] ?? 0;
  const parkEnd = n + Math.floor((count - 1 - n) / 2); // farthest card (in the loop) that waits at the end edge

  for (let k = 0; k < count; k++) {
    const d = (((k - active) % count) + count) % count;
    if (d === 0) { widths[k] = open; offsets[k] = 0; continue; }
    if (d <= n) {
      let x = open + gap;
      for (let j = 0; j < d - 1; j++) x += sides[j]! + gap;
      widths[k] = sides[d - 1]!;
      offsets[k] = x;
      continue;
    }
    hidden[k] = true;
    widths[k] = first;
    offsets[k] = d <= parkEnd ? width + gap : -(first + gap);
  }

  const scale = Math.max(0.5, Math.min(1.2, (open - 16) / (mobile ? 470 : 520), (height - 130) / 400));
  return { widths, offsets, hidden, gap, scale, mobile };
}

/* ------------------------------ scenes -------------------------------- */

interface Ctx {
  /** UI string from `tour.ui.*` */
  u: (key: string, vars?: Record<string, unknown>) => string;
  /** Per-trade example text from `tour.trades.<trade>.*` */
  x: (field: string) => string;
  /** Array of strings from `tour.ui.*` */
  list: (key: string) => string[];
  /** Field of the open card, from `tour.items.<key>.*` */
  i: (field: string) => string;
}

const at = (left: number, top: number, width: number | undefined, delay: number): CSSProperties =>
  ({ insetInlineStart: left, top, width, '--d': `${delay}s` }) as CSSProperties;
const ic = { size: 22, 'aria-hidden': true as const };

function Hd({ icon, title, sub, badge }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; badge?: string }) {
  return (
    <div className="ft-hd">
      <span className="ft-av">{icon}</span>
      <span><b>{title}</b>{sub ? <small>{sub}</small> : null}</span>
      {badge ? <em>{badge}</em> : null}
    </div>
  );
}

const WAVE = [10, 39, 51, 41, 19, 17, 18, 12, 18, 10, 30, 47, 46, 25, 27, 49, 49, 30, 11, 20, 15, 15, 15, 20, 40, 49, 37, 12, 41, 52, 41, 19, 19, 21];
const STARS: ReadonlyArray<readonly [number, number]> = [[10, 8], [141, 79], [272, 150], [403, 221], [34, 62], [165, 133], [296, 204], [427, 45], [58, 116], [189, 187], [320, 28], [451, 99], [82, 170], [213, 11], [344, 82], [475, 153], [106, 224], [237, 65]];
const CHECK = <Check size={22} strokeWidth={2.6} aria-hidden="true" />;

/** Simple artwork for the cards that are mostly a page link: one icon and one card. Meant to sit under a photo. */
const plain = (Icon: LucideIcon) => (c: Ctx): ReactNode => (
  <>
    <div className="ft-ui ft-in" style={at(70, 40, 380, 0.15)}><Hd icon={<Icon {...ic} />} title={c.i('short')} sub={c.i('line')} /></div>
    <div className="ft-core ft-in" style={at(215, 190, undefined, 0.6)}><Icon size={40} aria-hidden="true" /></div>
  </>
);

const SCENES: Record<TourKey, (c: Ctx) => ReactNode> = {
  call: (c) => (
    <>
      <div className="ft-ui ft-in" style={at(70, 28, 380, 0.1)}>
        <Hd icon={<Phone {...ic} />} title={c.u('incomingCall')} sub={c.x('issue')} badge={c.u('live')} />
        <div className="ft-wave">{WAVE.map((h, i) => <i key={i} style={{ height: h, animationDelay: `${-((i * 0.137) % 1.2).toFixed(2)}s` }} />)}</div>
      </div>
      <div className="ft-ui ft-bub ft-in" style={at(40, 212, 300, 0.7)}><small>{c.u('sarah')}</small><p>{c.x('ask')}</p></div>
      <div className="ft-ui ft-bub ft-me ft-in" style={at(180, 296, 300, 1.5)}><small>{c.u('caller')}</small><p>{c.x('reply')}</p></div>
    </>
  ),
  night: (c) => (
    <>
      <div className="ft-stars" aria-hidden="true">{STARS.map(([l, t], i) => <i key={i} style={{ left: l, top: t, animationDelay: `${-((i * 0.41) % 2.2).toFixed(2)}s` }} />)}</div>
      <div className="ft-ui ft-dark ft-in" style={at(150, 24, 220, 0.1)}><div className="ft-clock">{c.u('clock')}<small>{c.u('clockSub')}</small></div></div>
      <div className="ft-ui ft-in" style={at(80, 170, 360, 0.7)}><Hd icon={<Phone {...ic} />} title={c.u('incomingCall')} sub={c.x('issue')} badge={c.u('answered')} /></div>
      <div className="ft-ui ft-ok ft-in" style={at(110, 280, 340, 1.5)}><Hd icon={CHECK} title={c.u('bookedTomorrow')} sub={c.u('bookedTomorrowSub', { job: c.x('job') })} /></div>
    </>
  ),
  intake: (c) => (
    <div className="ft-ui ft-in" style={at(90, 30, 340, 0.1)}>
      <Hd icon={<ClipboardList {...ic} />} title={c.u('jobDetails')} sub={c.u('filledDuring')} />
      <ul className="ft-rows">
        {[[c.u('rowProblem'), c.x('issue')], [c.u('rowAddress'), c.u('addressValue')], [c.u('rowStarted'), c.u('startedValue')], [c.u('rowBest'), c.u('bestValue')]].map(([k, v], i) => (
          <li key={k} className="ft-in" style={{ '--d': `${0.4 + i * 0.4}s` } as CSSProperties}><Check size={22} strokeWidth={2.6} aria-hidden="true" /><span>{k}<b>{v}</b></span></li>
        ))}
      </ul>
    </div>
  ),
  book: (c) => {
    const slots = c.list('slots');
    return (
      <>
        <div className="ft-ui ft-in" style={at(75, 30, 370, 0.1)}>
          <Hd icon={<CalendarCheck {...ic} />} title={c.u('pickTime')} sub={c.u('weekday')} />
          <div className="ft-slots">{slots.map((s, i) => <span key={s} className={[0, 2, 6].includes(i) ? 'ft-off' : i === 4 ? 'ft-sel' : undefined}>{s}</span>)}</div>
        </div>
        <div className="ft-ui ft-ok ft-in" style={at(105, 262, 340, 1.3)}><Hd icon={CHECK} title={c.u('bookedFor')} sub={c.u('onSchedule', { job: c.x('job') })} /></div>
      </>
    );
  },
  sms: (c) => (
    <div className="ft-phone ft-in" style={{ '--d': '.05s' } as CSSProperties}>
      <u />
      <div className="ft-msgs">
        <span className="ft-miss ft-in" style={{ '--d': '.3s' } as CSSProperties}>{c.u('missedCall')}</span>
        <p className="ft-in" style={{ '--d': '.8s' } as CSSProperties}>{c.u('smsAsk')}</p>
        <p className="ft-me ft-in" style={{ '--d': '1.5s' } as CSSProperties}>{c.x('sms')}</p>
        <p className="ft-in" style={{ '--d': '2.2s' } as CSSProperties}>{c.u('smsOffer')}</p>
        <p className="ft-me ft-in" style={{ '--d': '2.9s' } as CSSProperties}>{c.u('smsYes')}</p>
      </div>
    </div>
  ),
  urgent: (c) => (
    <>
      <div className="ft-rings" aria-hidden="true"><i /><i /><i /></div>
      <div className="ft-ui ft-bad ft-in" style={at(90, 34, 340, 0.15)}><Hd icon={<TriangleAlert {...ic} />} title={c.x('urgent')} sub={c.u('flagged')} badge={c.u('urgentBadge')} /></div>
      <div className="ft-hub ft-in" style={at(215, 147, undefined, 0.6)}><Phone size={40} aria-hidden="true" /></div>
      <div className="ft-ui ft-ok ft-in" style={at(90, 278, 340, 1.3)}><Hd icon={CHECK} title={c.u('onCall')} sub={c.u('handedOver')} badge={c.u('paged')} /></div>
    </>
  ),
  wx: (c) => (
    <>
      <div className="ft-ui ft-in" style={at(100, 30, 320, 0.15)}>
        <Hd icon={<Thermometer {...ic} />} title={c.u('weatherTitle')} sub={c.u('weatherSub')} />
        <div className="ft-wx"><div><b dir="ltr">{c.x('wxTemp')}</b><span>{c.u('temperature')}</span></div><div><b dir="ltr">{c.x('wxWind')}</b><span>{c.u('wind')}</span></div></div>
      </div>
      <div className="ft-ui ft-bub ft-in" style={at(130, 238, 340, 1.1)}><small>{c.u('sarah')}</small><p>{c.x('wxSay')}</p></div>
    </>
  ),
  board: (c) => {
    const L = c.list('lanes'); // 8 entries: tech1 job/time ×2, tech2 job/time, tech2 estimate, tech3 job, open
    return (
      <div className="ft-ui ft-in" style={at(35, 35, 450, 0.1)}>
        <Hd icon={<Columns3 {...ic} />} title={c.u('today')} sub={c.u('threeTechs')} />
        <div className="ft-lanes">
          <div className="ft-lane"><b>{c.u('tech1')}</b>
            <p className="ft-in" style={{ '--d': '.3s', height: 62 } as CSSProperties}>{L[0]}<small dir="ltr">9:00</small></p>
            <p className="ft-in" style={{ '--d': '.6s', height: 104 } as CSSProperties}>{L[1]}<small dir="ltr">11:00</small></p></div>
          <div className="ft-lane"><b>{c.u('tech2')}</b>
            <p className="ft-hot ft-in" style={{ '--d': '.55s', height: 92 } as CSSProperties}>{c.x('job')}<small dir="ltr">9:30</small></p>
            <p className="ft-in" style={{ '--d': '.85s', height: 62 } as CSSProperties}>{L[2]}<small dir="ltr">1:00</small></p></div>
          <div className="ft-lane"><b>{c.u('tech3')}</b>
            <p className="ft-in" style={{ '--d': '.8s', height: 76 } as CSSProperties}>{L[3]}<small dir="ltr">10:00</small></p>
            <p className="ft-free ft-in" style={{ '--d': '1.1s', height: 90 } as CSSProperties}>{L[4]}<small dir="ltr">2:00</small></p></div>
        </div>
      </div>
    );
  },
  disp: (c) => (
    <>
      <svg className="ft-map" viewBox="0 0 520 400" aria-hidden="true">
        <g className="ft-street"><path d="M-20 70L540 40M-20 180L540 150M-20 300L540 270M90 -20L130 420M260 -20L300 420M420 -20L460 420" /></g>
        <path className="ft-route" pathLength={1} d="M105 298C190 290 180 205 275 195S330 90 420 80" />
        <circle cx="105" cy="298" r="15" style={{ fill: 'rgb(var(--bg-secondary))' }} /><circle cx="105" cy="298" r="6" style={{ fill: 'rgb(var(--text-primary))' }} />
        <circle cx="420" cy="80" r="22" style={{ fill: 'rgb(var(--text-primary))' }} /><circle cx="420" cy="80" r="8" style={{ fill: 'rgb(var(--bg-secondary))' }} />
      </svg>
      <div className="ft-ui ft-in" style={at(30, 30, 260, 0.2)}><Hd icon={<Route {...ic} />} title={c.x('next')} sub={c.u('nextSub')} /></div>
      <div className="ft-ui ft-ok ft-in" style={at(220, 266, 270, 1.4)}><Hd icon={CHECK} title={c.u('bestMatch')} sub={c.x('tech')} badge={c.u('assign')} /></div>
    </>
  ),
  photo: (c) => (
    <>
      <div className="ft-ui ft-in" style={at(95, 20, 330, 0.15)}>
        <div className="ft-shot"><PhotoArt /></div>
        <b className="ft-title">{c.x('find')}</b><small>{c.x('note')}</small>
        <div className="ft-btn">{c.u('signReport')}</div>
      </div>
      <div className="ft-ui ft-chip ft-in" style={at(315, 338, undefined, 1.8)}>{CHECK}{c.u('signed')}</div>
    </>
  ),
  approve: (c) => (
    <div className="ft-phone ft-in" style={{ '--d': '.05s' } as CSSProperties}>
      <u />
      <div className="ft-msgs">
        <span className="ft-rep">{c.u('yourQuote')}</span>
        <div className="ft-quote ft-in" style={{ '--d': '.5s' } as CSSProperties}>
          <b>{c.x('quoteLine')}</b><span className="ft-amt" dir="ltr">{c.x('quoteAmt')}</span>
          <div className="ft-btn">{c.u('acceptQuote')}</div>
        </div>
        <p className="ft-me ft-in" style={{ '--d': '1.9s' } as CSSProperties}>{c.u('accepted')}</p>
        <p className="ft-in" style={{ '--d': '2.6s' } as CSSProperties}>{c.u('thanks')}</p>
      </div>
    </div>
  ),
  int: () => {
    const NODES = ['Google Calendar', 'HubSpot', 'Stripe', 'ServiceTitan', 'Housecall Pro', 'Jobber'] as const;
    const POS: ReadonlyArray<readonly [number, number]> = [[212, 8], [372, 84], [372, 252], [212, 318], [52, 252], [52, 84]];
    return (
      <>
        <svg className="ft-map" viewBox="0 0 520 400" aria-hidden="true">
          <g className="ft-wire">{POS.map(([l, t], i) => <path key={i} d={`M260 200L${l + 48} ${t + 36}`} />)}</g>
        </svg>
        {NODES.map((n, i) => <div key={n} className="ft-node ft-in" style={{ left: POS[i]![0], top: POS[i]![1], '--d': `${0.15 + i * 0.12}s` } as CSSProperties}><Plug size={22} aria-hidden="true" /><span>{n}</span></div>)}
        <div className="ft-core ft-in" style={{ left: 215, top: 155, '--d': '.05s' } as CSSProperties}>
          <svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="M5 6l7 13 7-13" /></svg>
        </div>
      </>
    );
  },
  dm: plain(MessageCircle),
  trades: plain(Wrench),
  proof: plain(BookOpen),
  secure: plain(ShieldCheck),
  plans: plain(Tag),
};

/** Same artwork for every trade except the subject; the visible subject follows the trade chip via data-trade on the root. */
function PhotoArt() {
  return (
    <svg viewBox="0 0 330 150" aria-hidden="true">
      <rect width="330" height="150" className="ft-f2" />
      <g className="ft-t0">
        <rect x="50" y="22" width="230" height="106" rx="8" className="ft-f3" />
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={66 + i * 22} y="30" width="8" height="90" rx="4" className="ft-f1" />)}
      </g>
      <g className="ft-t1">
        <rect x="0" y="65" width="330" height="30" className="ft-f1" />
        <rect x="104" y="48" width="14" height="64" className="ft-f3" /><rect x="214" y="44" width="14" height="72" className="ft-f3" />
        <path d="M221 100c-9 14-9 22 0 24s10-9 0-24z" className="ft-f4" />
      </g>
      <g className="ft-t2">
        <rect x="70" y="18" width="190" height="114" rx="6" className="ft-f3" />
        {Array.from({ length: 4 }, (_, i) => <rect key={i} x={90 + i * 42} y="34" width="30" height="46" rx="3" className="ft-f1" />)}
        <rect x="90" y="96" width="150" height="14" rx="3" className="ft-f1" />
      </g>
      <g className="ft-t3">
        {Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, k) => <rect key={`${r}-${k}`} x={-20 + k * 44 + (r % 2) * 22} y={r * 32} width="42" height="30" rx="3" className={(r + k) % 3 === 0 ? 'ft-f3' : 'ft-f1'} />))}
      </g>
      <circle cx="220" cy="80" r="32" className="ft-mark" />
    </svg>
  );
}

/* ------------------------------ component ------------------------------ */

const isRtl = (el: Element | null): boolean => (el?.closest('[dir]') as HTMLElement | null)?.getAttribute('dir') === 'rtl';

/** Where the soft circles of a card's artwork sit, so neighbouring cards never look the same. */
const artAt = (k: number): CSSProperties => ({ '--cx': `${22 + ((k * 37) % 56)}%`, '--cy': `${18 + ((k * 53) % 60)}%` }) as CSSProperties;

export function FeatureTour() {
  const { t } = useHomeT();
  const uid = useId();
  const loop = useMotionLoop<HTMLElement>();
  const motionReduced = useSyncExternalStore(subscribeMotion, isMotionReduced, () => false);
  const reduced = loop.reduced || motionReduced;

  const [active, setActive] = useState(0);
  const [trade, setTrade] = useState<TourTrade>('hvac');
  const [hold, setHold] = useState(false);
  const [sec, setSec] = useState<number>(TOUR_SECONDS[0]);
  const [photo, setPhoto] = useState<Record<string, 'ok' | 'no'>>({});
  const [size, setSize] = useState({ w: 1104, h: 520 });
  const trackRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const swipe = useRef<{ x: number; y: number; swiped: boolean } | null>(null);
  const firstRender = useRef(true);
  const count = TOUR_ITEMS.length;
  const item = TOUR_ITEMS[active]!;

  const select = useCallback((i: number) => setActive(((i % count) + count) % count), [count]);
  const move = useCallback((step: number) => setActive((a) => (((a + step) % count) + count) % count), [count]);

  /* Autoplay is driven by the progress bar's own animation: it ends -> next card. Frozen when held, paused, hidden or off screen. */
  const playing = !reduced && !loop.userPaused;
  const frozen = hold || !loop.running;
  const autoplayOn = playing && !frozen;

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    const measure = () => setSize({ w: el.clientWidth || 1104, h: el.clientHeight || 520 });
    measure();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Keep the active tab visible when the tab strip scrolls sideways (phones). Moves only the strip, never the page. */
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const strip = tabsRef.current, tab = tabRefs.current[active];
    if (!strip || !tab || strip.scrollWidth <= strip.clientWidth) return;
    const s = strip.getBoundingClientRect(), b = tab.getBoundingClientRect();
    strip.scrollBy({ left: b.left + b.width / 2 - (s.left + s.width / 2), behavior: scrollBehavior() });
  }, [active]);

  /* Load the next card's photo ahead of time; a missing file is remembered so it is not requested again. */
  useEffect(() => {
    const key = TOUR_ITEMS[(active + 1) % count]!.key;
    if (photo[key]) return undefined;
    const im = new Image();
    im.onload = () => setPhoto((p) => ({ ...p, [key]: 'ok' }));
    im.onerror = () => setPhoto((p) => ({ ...p, [key]: 'no' }));
    im.src = `/images/spotlight/${key}.webp`;
    return () => { im.onload = null; im.onerror = null; };
  }, [active, count, photo]);

  const layout = computeTourLayout(size.w, size.h, count, active);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = isRtl(e.currentTarget);
    const next = rtl ? 'ArrowLeft' : 'ArrowRight', prev = rtl ? 'ArrowRight' : 'ArrowLeft';
    let to: number | null = null;
    if (e.key === next) to = active + 1; else if (e.key === prev) to = active - 1; else if (e.key === 'Home') to = 0; else if (e.key === 'End') to = count - 1;
    if (to === null) return;
    e.preventDefault();
    const i = ((to % count) + count) % count;
    select(i);
    tabRefs.current[i]?.focus();
  };

  const onPointerDown = (e: ReactPointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY, swiped: false }; };
  const onPointerUp = (e: ReactPointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
      s.swiped = true;
      move((dx < 0) !== isRtl(trackRef.current) ? 1 : -1);
    }
  };

  const ctx: Ctx = {
    u: (k, vars) => t(`tour.ui.${k}`, vars),
    x: (f) => t(`tour.trades.${trade}.${f}`),
    i: (f) => t(`tour.items.${item.key}.${f}`),
    list: (k) => { const v = t(`tour.ui.${k}`, { returnObjects: true }) as unknown; return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []; },
  };
  const itemText = (f: string) => t(`tour.items.${item.key}.${f}`);
  const panelId = `${uid}-panel`;
  const eyebrowText = t('tour.eyebrow');
  const ActiveIcon = item.icon;

  return (
    <section
      ref={loop.ref}
      id="tour"
      aria-labelledby={`${uid}-h`}
      aria-roledescription="carousel"
      className={`ft ${sectionY} border-t border-border`}
      data-trade={trade}
      data-hold={String(frozen)}
      style={{ '--ft-dur': `${sec}s`, '--ft-k': Math.min(1, sec / 6) } as CSSProperties}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHold(true); }}
      onPointerLeave={() => setHold(false)}
      onFocus={(e) => {
        if (e.target instanceof HTMLElement && e.target.dataset.tourPause !== undefined) return;
        try { if (e.target.matches(':focus-visible')) setHold(true); } catch { /* selector unsupported: no hold */ }
      }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHold(false); }}
    >
      <div className={container}>
        <div className="ft-head">
          <div>
            {eyebrowText ? <p className={eyebrow}>{eyebrowText}</p> : null}
            <h2 id={`${uid}-h`} className="ft-h">{t('tour.title')}</h2>
            <p className="ft-sub">{t('tour.lead')}</p>
          </div>
          <div className="ft-nav">
            <button type="button" onClick={() => move(-1)} aria-label={t('tour.controls.prev')} className="focus-ring ft-navbtn">
              <ArrowLeft size={20} aria-hidden="true" className="rtl:-scale-x-100" />
            </button>
            {!reduced && (
              <button type="button" data-tour-pause="" onClick={loop.toggle} aria-label={t(loop.userPaused ? 'tour.controls.play' : 'tour.controls.pause')} className="focus-ring ft-navbtn">
                {loop.userPaused ? <Play size={18} aria-hidden="true" className="rtl:-scale-x-100" /> : <Pause size={18} aria-hidden="true" />}
              </button>
            )}
            <button type="button" onClick={() => move(1)} aria-label={t('tour.controls.next')} className="focus-ring ft-navbtn">
              <ArrowRight size={20} aria-hidden="true" className="rtl:-scale-x-100" />
            </button>
          </div>
        </div>

        <div className="ft-bar">
          <div role="group" aria-label={t('tour.tradeGroup')} className="ft-cluster">
            <span className="ft-label">{t('tour.tradeLabel')}</span>
            <div className="ft-seg">
              {TOUR_TRADES.map((k) => (
                <button key={k} type="button" aria-pressed={k === trade} onClick={() => setTrade(k)} className="focus-ring">
                  {t(`tour.trades.${k}.name`)}
                </button>
              ))}
            </div>
          </div>
          {!reduced && (
            <div role="group" aria-label={t('tour.controls.speed')} className="ft-cluster">
              <span className="ft-label">{t('tour.controls.speed')}</span>
              <div className="ft-seg">
                {TOUR_SECONDS.slice().sort((a, b) => a - b).map((n) => (
                  <button key={n} type="button" aria-pressed={n === sec} onClick={() => setSec(n)} className="focus-ring">
                    {n}s
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          ref={trackRef}
          className="ft-track"
          style={{ '--ft-aw': `${layout.widths[active]}px`, '--ft-s': layout.scale, '--ft-gap': `${layout.gap}px` } as CSSProperties}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onClickCapture={(e) => { if (swipe.current?.swiped) { e.stopPropagation(); swipe.current.swiped = false; } }}
        >
          {TOUR_ITEMS.map((it, k) => {
            const open = k === active, Icon = it.icon;
            return (
              <div
                key={it.key}
                role="presentation"
                aria-hidden="true"
                data-open={open}
                data-hidden={String(layout.hidden[k])}
                data-photo={String(photo[it.key] === 'ok')}
                className={`ft-card ft-tone-${it.tone}`}
                style={{ '--x': `${layout.offsets[k]}px`, '--w': `${layout.widths[k]}px`, ...artAt(k) } as CSSProperties}
                onClick={() => { if (!open) select(k); }}
              >
                <div className="ft-art" />
                <div className="ft-side"><Icon size={20} aria-hidden="true" /><span>{t(`tour.items.${it.key}.short`)}</span></div>
                {open && (
                  <>
                    <div key={`${it.key}-${trade}`} className="ft-scene"><div className="ft-stage">{SCENES[it.key](ctx)}</div></div>
                    {photo[it.key] !== 'no' && (
                      <img
                        className="ft-photo"
                        src={`/images/spotlight/${it.key}.webp`}
                        alt=""
                        decoding="async"
                        draggable={false}
                        onLoad={() => setPhoto((p) => (p[it.key] === 'ok' ? p : { ...p, [it.key]: 'ok' }))}
                        onError={() => setPhoto((p) => ({ ...p, [it.key]: 'no' }))}
                      />
                    )}
                    <p className="ft-cap">{t(`tour.items.${it.key}.title`)}</p>
                    <span className="ft-ico"><ActiveIcon size={24} aria-hidden="true" /></span>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div ref={tabsRef} role="tablist" aria-label={t('tour.controls.tabs')} className="ft-tabs" onKeyDown={onTabKey}>
          {TOUR_ITEMS.map((it, k) => (
            <button
              key={it.key}
              ref={(el) => { tabRefs.current[k] = el; }}
              id={`${uid}-tab-${k}`}
              type="button"
              role="tab"
              aria-selected={k === active}
              aria-controls={panelId}
              tabIndex={k === active ? 0 : -1}
              title={t(`tour.items.${it.key}.short`)}
              className="ft-tab focus-ring"
              onClick={() => select(k)}
            >
              {k === active && (
                <span
                  key={`${k}-${trade}-${sec}`}
                  aria-hidden="true"
                  className="ft-fill"
                  data-run={playing}
                  data-hold={frozen}
                  onAnimationEnd={(e) => { if (playing && e.animationName === 'ft-fill') move(1); }}
                />
              )}
              <span className="sr-only">{t(`tour.items.${it.key}.short`)}</span>
            </button>
          ))}
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${active}`}
          aria-live={autoplayOn ? 'off' : 'polite'}
          className="ft-desc"
        >
          <div className="ft-copy">
            <h3 className="ft-line">{itemText('line')}</h3>{' '}
            <p className="ft-text">{itemText('desc')}</p>
          </div>
          <ButtonLink to={item.href} variant="secondary" size="sm" className="flex-none" onClick={() => trackHomeCta('tour_cta', { item: item.key })}>
            {itemText('cta')}
            <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
          </ButtonLink>
        </div>
        <p className="ft-note">{t('tour.note')}</p>
      </div>
    </section>
  );
}
