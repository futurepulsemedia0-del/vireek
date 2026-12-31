import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onCLS, onINP, onLCP } from 'web-vitals';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Stat } from '@/components/ui/Stat';
import { StatusDot } from '@/components/ui/StatusDot';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useFormat } from '@/hooks/useFormat';
import { GLOSSARY_TERMS } from '@/lib/glossary';
import { EASE } from '@/lib/motion';
import { findSmallText } from '@/lib/typeAudit';
import { BRAND_COLORS } from '@/styles/tokens.generated';
import { TYPE_SCALE } from '../../../scripts/type/type-scale.mjs';
import hubEn from '@/locales/en/sarahHub.json';
import learnEn from '@/locales/en/sarahLearn.json';
import studioEn from '@/locales/en/sarahStudio.json';
import studioFa from '@/locales/fa/sarahStudio.json';
import {
  ADRS, BUNDLE_BUDGETS, DURATIONS, EVENTS, LIGHTHOUSE_BUDGETS, SWATCHES,
  contrastReport, flattenStrings, maskPhone, readingGrade, runChecks, wilson, type CheckResult, type Theme,
} from './data';
import { COMPONENT_COUNT } from './ComponentsSection';
import { Section, SpecTable, SubTitle, panel } from './parts';
import { STUDIO_NS } from './i18n';

const STRINGS = [
  ...flattenStrings(hubEn).map(([k, v]) => [`sarahHub:${k}`, v] as const),
  ...flattenStrings(learnEn).map(([k, v]) => [`sarahLearn:${k}`, v] as const),
];
const GLOSSARY = GLOSSARY_TERMS.filter((g) => g.category === 'ai-voice' || g.category === 'telephony');

export function OverviewSection({ theme }: { theme: Theme }) {
  const { t } = useTranslation(STUDIO_NS);
  const f = useFormat();
  const contrast = contrastReport();
  const palette = BRAND_COLORS[theme] as Record<string, string>;
  return (
    <Section id="overview" lead={t('lead.overview')}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
        <Stat label={t('stat.components')} value={f.number(COMPONENT_COUNT)} />
        <Stat label={t('stat.events')} value={f.number(EVENTS.length)} />
        <Stat label={t('stat.decisions')} value={f.number(ADRS.length)} />
        <Stat label={t('stat.contrast')} value={`${f.number(contrast.filter((r) => r.pass).length)} / ${f.number(contrast.length)}`} />
      </div>
      <SubTitle>{t('tokens')}</SubTitle>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
        {SWATCHES.map((name) => (
          <li key={name} className="flex items-center gap-2 rounded-inset border border-border bg-bg-secondary p-2">
            <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-inset border border-border-strong" style={{ backgroundColor: palette[name] }} />
            <span dir="ltr" className="min-w-0 text-xs text-text-secondary">
              <span className="block truncate font-mono">--{name}</span>
              <span className="block font-mono">{palette[name]}</span>
            </span>
          </li>
        ))}
      </ul>
      <SubTitle>{t('type')}</SubTitle>
      <SpecTable
        caption={t('type')}
        head={[t('token'), t('value'), t('description')]}
        rows={TYPE_SCALE.map((s) => ({ key: s.name, cells: [<code className="font-mono text-xs">text-{s.name}</code>, <span dir="ltr">{s.rem}rem / {s.lineHeight}</span>, <span dir="ltr">{s.role}</span>] }))}
      />
    </Section>
  );
}

export function ContentSection() {
  const { t } = useTranslation(STUDIO_NS);
  const f = useFormat();
  const [amount, setAmount] = useState('');
  const [query, setQuery] = useState('');
  const [now] = useState(() => new Date());
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? STRINGS.filter(([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q)) : STRINGS;
  }, [query]);
  const grade = useMemo(() => readingGrade(STRINGS.map(([, v]) => v)), []);
  const value = amount === '' ? null : Number(amount);

  return (
    <Section id="content">
      <SubTitle>{t('principles')}</SubTitle>
      <div className="grid gap-3 md:grid-cols-3">
        {['error', 'empty', 'denied'].map((k) => <p key={k} className={`${panel} text-sm text-text-primary`}>{t(`formula.${k}`)}</p>)}
      </div>
      <SubTitle>{t('formats')}</SubTitle>
      <div className="mb-3 max-w-xs"><Input type="number" inputMode="decimal" label={t('amount')} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <SpecTable
        caption={t('formats')}
        head={[t('property'), t('value')]}
        rows={[
          { key: 'money', cells: [t('money'), f.currency(value, 'USD')] },
          { key: 'number', cells: [t('number'), f.number(value)] },
          { key: 'date', cells: [t('date'), f.dateTime(now)] },
        ]}
      />
      <SubTitle>{t('glossary')} ({f.number(GLOSSARY.length)})</SubTitle>
      <SpecTable caption={t('glossary')} head={[t('term'), t('meaning')]} rows={GLOSSARY.map((g) => ({ key: g.slug, cells: [<span dir="ltr">{g.term}</span>, <span dir="ltr" lang="en">{g.definition}</span>] }))} />
      <SubTitle>{t('strings')}</SubTitle>
      <p className="mb-2 text-xs text-text-muted">{t('grade')}: {f.number(grade, { maximumFractionDigits: 1 })}</p>
      <div className="mb-2 max-w-xs"><Input type="search" label={t('search')} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <p role="status" className="mb-2 text-xs text-text-muted">{matches.length ? t('shown', { shown: f.number(Math.min(matches.length, 100)), total: f.number(matches.length) }) : t('noMatch')}</p>
      <SpecTable caption={t('strings')} head={[t('key'), 'EN']} rows={matches.slice(0, 100).map(([k, v]) => ({ key: k, cells: [<code dir="ltr" className="break-all font-mono text-xs">{k}</code>, <span dir="ltr" lang="en">{v}</span>] }))} />
    </Section>
  );
}

export function AnalyticsSection() {
  const { t } = useTranslation(STUDIO_NS);
  const f = useFormat();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const events = EVENTS.filter((e) => !q || `${e.name} ${e.owner} ${e.description}`.toLowerCase().includes(q));
  return (
    <Section id="analytics" lead={t('lead.analytics')}>
      <div className="mb-2 max-w-xs"><Input type="search" label={t('search')} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <p role="status" className="mb-2 text-xs text-text-muted">{events.length ? t('shown', { shown: f.number(events.length), total: f.number(EVENTS.length) }) : t('noMatch')}</p>
      <SpecTable
        caption={t('nav.analytics')}
        head={[t('event'), t('owner'), t('description'), t('properties')]}
        rows={events.map((e) => ({ key: e.name, cells: [<code dir="ltr" className="font-mono text-xs">{e.name}</code>, e.owner, <span dir="ltr">{e.description}</span>, <span dir="ltr" className="font-mono text-xs">{e.properties.join(', ') || '—'}</span>] }))}
      />
    </Section>
  );
}

export function TrustSection() {
  const { t } = useTranslation(STUDIO_NS);
  const f = useFormat();
  const [k, setK] = useState('');
  const [n, setN] = useState('');
  const [phone, setPhone] = useState('');
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const range = k !== '' && n !== '' ? wilson(Number(k), Number(n)) : null;
  return (
    <Section id="trust">
      <div className="grid gap-3 md:grid-cols-3">
        <div className={panel}>
          <h3 className="mb-2 text-base font-semibold">{t('confidence')}</h3>
          <div className="grid grid-cols-2 gap-2">
            <Input type="number" min={0} label={t('successes')} value={k} onChange={(e) => setK(e.target.value)} />
            <Input type="number" min={1} label={t('trials')} value={n} onChange={(e) => setN(e.target.value)} />
          </div>
          <p role="status" className="mt-2 text-sm text-text-secondary">
            {range ? t('interval', { low: f.percent(range[0]), high: f.percent(range[1]) }) : t('enterNumbers')}
            {range && Number(n) < 10 && <span className="block text-warning-text">{t('smallSample')}</span>}
          </p>
        </div>
        <div className={panel}>
          <h3 className="mb-2 text-base font-semibold">{t('sensitive')}</h3>
          <p className="mb-3 text-sm text-text-secondary">{t('sensitiveBody')}</p>
          <Button variant="secondary" onClick={() => { setConfirmed(false); setOpen(true); }}>{t('tryDialog')}</Button>
          <p role="status" className="mt-2 text-sm text-text-secondary">{confirmed ? t('confirmed') : ''}</p>
        </div>
        <div className={panel}>
          <h3 className="mb-2 text-base font-semibold">{t('masking')}</h3>
          <Input type="tel" autoComplete="off" label={t('phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <p className="mt-2 text-sm">{t('masked')}: <span dir="ltr" className="font-mono">{maskPhone(phone) || '—'}</span></p>
          <p className="mt-1 text-xs text-text-muted">{t('maskNote')}</p>
        </div>
      </div>
      <ConfirmDialog open={open} title={t('dialogTitle')} description={t('dialogBody')} recoverable onCancel={() => setOpen(false)} onConfirm={() => { setOpen(false); setConfirmed(true); }} />
    </Section>
  );
}

export function MotionSection() {
  const { t } = useTranslation(STUDIO_NS);
  const [moved, setMoved] = useState<Record<string, boolean>>({});
  const curve = `cubic-bezier(${EASE.join(', ')})`;
  return (
    <Section id="motion" lead={t('lead.motion')}>
      <p className="mb-2 text-sm text-text-secondary">{t('easing')}: <code dir="ltr" className="font-mono text-xs">{curve}</code></p>
      <SpecTable
        caption={t('nav.motion')}
        head={[t('token'), 'ms', t('preview')]}
        rows={DURATIONS.map((d) => ({
          key: d.name,
          cells: [
            <code className="font-mono text-xs">duration-{d.name}</code>,
            d.ms,
            <div className="flex items-center gap-3">
              <Button size="xs" variant="secondary" onClick={() => setMoved((m) => ({ ...m, [d.name]: !m[d.name] }))}>{t('play')}</Button>
              <div dir="ltr" aria-hidden="true" className="h-4 w-24">
                <div className={`h-4 w-4 rounded-full bg-cta transition-transform motion-reduce:transition-none ${moved[d.name] ? 'translate-x-20' : ''}`} style={{ transitionDuration: `${d.ms}ms`, transitionTimingFunction: curve }} />
              </div>
            </div>,
          ],
        }))}
      />
    </Section>
  );
}

export function PerformanceSection() {
  const { t } = useTranslation(STUDIO_NS);
  const f = useFormat();
  const [vitals, setVitals] = useState<Record<string, number>>({});
  useEffect(() => {
    let active = true;
    const save = (m: { name: string; value: number }) => { if (active) setVitals((v) => ({ ...v, [m.name]: m.value })); };
    const options = { reportAllChanges: true };
    onLCP(save, options);
    onCLS(save, options);
    onINP(save, options);
    return () => { active = false; };
  }, []);
  const live: Record<string, string | undefined> = {
    'largest-contentful-paint': vitals.LCP === undefined ? undefined : `${f.number(Math.round(vitals.LCP))} ms`,
    'cumulative-layout-shift': vitals.CLS === undefined ? undefined : f.number(vitals.CLS, { maximumFractionDigits: 3 }),
  };
  return (
    <Section id="performance" lead={t('perfNote')}>
      <SpecTable
        caption={t('nav.performance')}
        head={[t('budget'), t('target'), t('measured')]}
        rows={[
          ...LIGHTHOUSE_BUDGETS.map((b) => ({ key: b.name, cells: [<span dir="ltr">{b.name}</span>, <span dir="ltr">{b.target}</span>, live[b.name] ?? t('notMeasured')] })),
          { key: 'inp', cells: ['INP', '—', vitals.INP === undefined ? t('notMeasured') : `${f.number(Math.round(vitals.INP))} ms`] },
          ...BUNDLE_BUDGETS.map((b) => ({ key: b.name, cells: [<span dir="ltr">{b.name}</span>, <span dir="ltr">{b.target}</span>, 'CI'] })),
        ]}
      />
    </Section>
  );
}

export function DecisionsSection() {
  const { t } = useTranslation(STUDIO_NS);
  return (
    <Section id="decisions">
      {ADRS.length === 0 && <p className="text-sm text-text-secondary">{t('noAdr')}</p>}
      <div className="grid gap-3">
        {ADRS.map((a) => (
          <details key={a.file} className={panel}>
            <summary className="focus-ring min-h-[24px] cursor-pointer text-sm font-semibold"><span dir="ltr">{a.title}</span></summary>
            <div dir="ltr" lang="en" className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm text-text-secondary" tabIndex={0}>{a.body}</div>
          </details>
        ))}
      </div>
    </Section>
  );
}

export function ChecksSection({ revision }: { revision: string }) {
  const { t } = useTranslation(STUDIO_NS);
  const [results, setResults] = useState<CheckResult[]>([]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const root = document.getElementById('sarah-studio-root') ?? undefined;
      setResults(runChecks({
        enKeys: flattenStrings(studioEn).map(([k]) => k),
        faKeys: flattenStrings(studioFa).map(([k]) => k),
        smallText: findSmallText(root).length,
      }));
    });
    return () => cancelAnimationFrame(frame);
  }, [revision]);
  return (
    <Section id="checks" lead={t('checksNote')}>
      <SpecTable
        caption={t('nav.checks')}
        head={[t('check'), t('result'), t('evidence')]}
        rows={results.map((r) => ({ key: r.id, cells: [t(`chk.${r.id}`), <StatusDot tone={r.pass ? 'success' : 'danger'} label={t(r.pass ? 'pass' : 'fail')} />, <span dir="ltr" className="break-all font-mono text-xs">{r.evidence}</span>] }))}
      />
    </Section>
  );
}
