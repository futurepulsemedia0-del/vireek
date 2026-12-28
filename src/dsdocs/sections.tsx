import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Select } from '@/components/ui/Select';
import { StatusDot } from '@/components/ui/StatusDot';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { SARAH_STATES } from '@/components/sarah/sarahOrb.logic';
import { TYPE_SCALE } from '../../scripts/type/type-scale.mjs';
import * as C from './content';
import data from './inventory.generated.json';
import type { Palettes } from './palette';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { contrastRows, liveChecks, ruleTotals, scoreSummary, windowRows, type Inventory } from './model';

const inv = data as Inventory;

export interface Ctx { t: (l: C.L) => string; lang: 'en' | 'fa'; theme: 'light' | 'dark'; palettes: Palettes; q: string; setQ: (q: string) => void; num: (n: number) => string }

const H2 = ({ children }: { children: ReactNode }) => <h2 className="mt-8 mb-2 text-h3 text-text-primary">{children}</h2>;
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
const Mono = ({ children }: { children: ReactNode }) => <code dir="ltr" className="font-mono text-xs">{children}</code>;
const Swatch = ({ color }: { color: string }) => <span aria-hidden="true" className="inline-block size-7 shrink-0 rounded-chip border border-border-strong" style={{ background: color }} />;

/** Simple read-only table on top of the shared DataTable. */
function Table({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <DataTable
      caption={caption}
      minWidth={480}
      rows={rows.map((cells, id) => ({ id: String(id), cells }))}
      getRowId={(r) => r.id}
      columns={head.map((h, i) => ({ key: String(i), header: h, cell: (r: { cells: ReactNode[] }) => r.cells[i] }))}
    />
  );
}

const FACTS = {
  patterns: C.PATTERNS.length, states: C.STATES.length, risks: C.RISKS.length, anti: C.ANTI.length, glossary: C.GLOSSARY.length,
  specs: C.SPECS.length, sources: C.SOURCES.length, rollout: C.ROLLOUT.length,
  missingFa: [...Object.values(C.UI), ...Object.values(C.H), ...Object.values(C.TITLES), ...C.STATES.flat(), ...C.RISKS.flat()].filter((l) => !l[1]).length,
};
const checksFor = ({ light, dark }: Palettes) => liveChecks(inv, light, dark, FACTS);
const STATUS = { pass: ['success', C.UI.pass], fail: ['danger', C.UI.fail], notRun: ['warning', C.UI.notRun], notBuilt: ['neutral', C.H.notBuilt] } as const;

function ChecksTable({ t, num, palettes }: Ctx) {
  const checks = checksFor(palettes);
  const s = scoreSummary(checks);
  return (
    <>
      <p className="mb-3 text-text-secondary">{num(s.passPct)}% {t(C.H.evaluated)} · {num(s.unevaluatedPct)}% {t(C.H.unevaluated)}</p>
      <Table caption={t(C.UI.checks)} head={[t(C.H.check), t(C.H.status), t(C.H.evidence)]}
        rows={checks.map((c) => [t(c.label), <StatusDot key="s" tone={STATUS[c.status][0]} label={t(STATUS[c.status][1])} />, <Mono key="e">{c.evidence}</Mono>])} />
    </>
  );
}

export function DevPanel(ctx: Ctx & { onClose: () => void }) {
  return (
    <aside aria-label={ctx.t(C.UI.checks)} className="fixed bottom-3 end-3 z-overlay max-h-96 w-11/12 max-w-xl overflow-auto rounded-overlay border border-border-strong bg-surface-overlay p-3">
      <Button variant="ghost" size="xs" onClick={ctx.onClose}>{ctx.t(C.UI.close)}</Button>
      <ChecksTable {...ctx} />
    </aside>
  );
}

function Overview({ t, num, palettes }: Ctx) {
  const stats: [number, C.SectionId][] = [[inv.components.length, 'components'], [C.PATTERNS.length, 'patterns'], [ruleTotals(inv).reduce((a, b) => a + b, 0), 'migration']];
  const s = scoreSummary(checksFor(palettes));
  const link = 'focus-ring text-sm text-accent-text underline';
  return (
    <>
      <p className="mb-4 max-w-prose text-text-secondary">{t(C.UI.lead)}</p>
      <Grid>
        {stats.map(([n, id]) => <Panel key={id}><p className="text-2xl text-text-primary">{num(n)}</p><a className={link} href={`?section=${id}`}>{t(C.TITLES[id])}</a></Panel>)}
        <Panel><p className="text-2xl text-text-primary">{num(s.pass)}/{num(s.evaluated)}</p><a className={link} href="?section=scorecard">{t(C.UI.checks)}</a></Panel>
      </Grid>
      <H2>{t(C.H.ideas)}</H2>
      <Grid>{C.IDEAS.map(([name, text]) => <Panel key={name} title={<span dir="ltr">{name}</span>}>{t(text)}</Panel>)}</Grid>
      <p className="mt-4 text-xs text-text-secondary">{t(C.UI.disclaimer)}</p>
    </>
  );
}

function Foundations({ t, theme, lang, palettes }: Ctx) {
  const palette = palettes[theme];
  return (
    <>
      <H2>{t(C.H.contrast)} ({theme})</H2>
      <Table caption={t(C.H.contrast)} head={[C.H.foreground, C.H.background, C.H.ratio, C.H.min, C.H.status].map(t)} rows={contrastRows(palette).map((r) => [
        <span key="f" className="flex items-center gap-2"><Swatch color={palette[r.fg] ?? ''} />{r.fg}</span>,
        <span key="b" className="flex items-center gap-2"><Swatch color={palette[r.bg] ?? ''} />{r.bg}</span>,
        `${r.ratio.toFixed(2)}:1`, `${r.min}:1`, <StatusDot key="s" tone={r.ok ? 'success' : 'danger'} label={t(r.ok ? C.UI.pass : C.UI.fail)} />,
      ])} />
      <H2>{t(C.H.tokens)} ({Object.keys(palette).length})</H2>
      <Grid>{Object.entries(palette).map(([k, v]) => <div key={k} className="flex items-center gap-2"><Swatch color={v} /><span className="min-w-0" dir="ltr"><Mono>--{k}</Mono><br /><span className="text-xs text-text-secondary">{v}</span></span></div>)}</Grid>
      <H2>{t(C.H.type)}</H2>
      <Panel><p className="font-display text-h1">Display · Source Serif 4</p><p className="font-sans">Source Serif 4 · <span className="tabular-nums">$1,284.50</span></p><p><Mono>font-mono · JOB-4821</Mono></p></Panel>
      <div className="mt-3"><Table caption={t(C.H.type)} head={[t(C.H.name), 'rem', t(C.H.lineHeight), t(C.H.role)]} rows={TYPE_SCALE.map((s) => [<Mono key="n">{s.name}</Mono>, s.rem, s.lineHeight, lang === 'fa' ? (C.TYPE_ROLES_FA[s.name] ?? s.role) : s.role])} /></div>
      <H2>{t(C.H.spacing)}</H2>
      <div className="flex flex-wrap items-end gap-3">{[4, 8, 12, 16, 20, 24, 32, 40, 48].map((s) => <div key={s} className="text-xs text-text-secondary"><div className="rounded-sm bg-accent-subtle-border" style={{ inlineSize: s, blockSize: s }} />{s}</div>)}</div>
      <div className="mt-3 flex flex-wrap gap-3">{['rounded-chip', 'rounded-control', 'rounded-surface', 'rounded-overlay'].map((r) => <div key={r} className={`${r} border border-border bg-bg-secondary px-5 py-4`}><Mono>{r}</Mono></div>)}</div>
      <H2>{t(C.H.motion)}</H2>
      <Table caption={t(C.H.motion)} head={[C.H.element, C.H.property, C.H.duration, C.H.easing, C.H.reduced].map(t)}
        rows={C.MOTION.map(([el, prop, ms, reduced]) => [t(el), <Mono key="p">{prop}</Mono>, <Mono key="d">{ms}</Mono>, <Mono key="e">--vrk-ease</Mono>, t(reduced)])} />
      <p className="mt-2 text-xs text-text-secondary"><Mono>--vrk-ease: cubic-bezier(0.16, 1, 0.3, 1)</Mono></p>
      <H2>Sarah Orb</H2>
      <Grid>{SARAH_STATES.map((s) => {
        const [name, shape] = C.ORB_COPY[s]!;
        return <Panel key={s} title={t(name)}><div className="flex items-center gap-4">{[16, 24, 40, 120].map((size) => <SarahOrb key={size} state={s} size={size} label={t(name)} />)}</div><p className="mt-2 text-xs text-text-secondary">{t(shape)}</p></Panel>;
      })}</Grid>
    </>
  );
}

const FILTERS = { all: () => true, noTest: (c) => !c.test, noStory: (c) => !c.story, unused: (c) => c.usedBy === 0 } satisfies Record<string, (c: Inventory['components'][number]) => boolean>;
const VARIANTS = ['primary', 'secondary', 'ghost', 'danger', 'link'] as const;
const SIZES = ['xs', 'sm', 'md', 'lg'] as const;

function Components({ t, q, setQ, num }: Ctx) {
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [variant, setVariant] = useState<(typeof VARIANTS)[number]>('primary');
  const [size, setSize] = useState<(typeof SIZES)[number]>('sm');
  const [loading, setLoading] = useState(false);
  const list = inv.components.filter((c) => FILTERS[filter](c) && c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const snippet = `<Button variant="${variant}" size="${size}"${loading ? ' loading' : ''}>Save changes</Button>`;
  const yesNo = (v: boolean) => <StatusDot tone={v ? 'success' : 'warning'} label={t(v ? C.UI.yes : C.UI.no)} />;
  return (
    <>
      <H2>{t(C.H.playground)}</H2>
      <Panel>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="w-40"><Select label={t(C.H.variant)} value={variant} onChange={(e) => setVariant(e.target.value as typeof variant)}>{VARIANTS.map((v) => <option key={v}>{v}</option>)}</Select></div>
          <div className="w-28"><Select label={t(C.H.size)} value={size} onChange={(e) => setSize(e.target.value as typeof size)}>{SIZES.map((v) => <option key={v}>{v}</option>)}</Select></div>
          <Button variant="secondary" selected={loading} onClick={() => setLoading((v) => !v)}>{t(C.H.loading)}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3"><Button variant={variant} size={size} loading={loading}>{t(C.H.save)}</Button><Button variant={variant} size={size} disabled>{t(C.H.disabled)}</Button></div>
        <pre dir="ltr" className="mt-3 overflow-x-auto rounded-inset bg-bg-tertiary p-3 font-mono text-xs">{snippet}</pre>
        <CopyButton text={snippet} label={t(C.UI.copy)} />
      </Panel>
      <H2>components/ui ({num(list.length)} {t(C.UI.results)})</H2>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-64"><Input id="ds-search" type="search" label={t(C.UI.search)} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => <Button key={k} variant="secondary" size="xs" selected={filter === k} onClick={() => setFilter(k)}>{t(C.UI[k])}</Button>)}
      </div>
      {list.length ? (
        <Table caption={t(C.TITLES.components)} head={[t(C.H.name), t(C.H.importedBy), t(C.H.test), 'Story', t(C.H.path)]} rows={list.map((c) => [<b key="n">{c.name}</b>, num(c.usedBy), yesNo(c.test), yesNo(c.story), <Mono key="p">{c.path}</Mono>])} />
      ) : (
        <Panel><p className="mb-2">{t(C.UI.none)}</p><Button size="xs" onClick={() => { setQ(''); setFilter('all'); }}>{t(C.UI.clear)}</Button></Panel>
      )}
    </>
  );
}

const ROW_H = 40;
function Findings({ t, num, lang }: Ctx) {
  const ruleLabel = (i: number) => (lang === 'fa' ? C.RULE_LABELS_FA[inv.rules[i]!.id] : undefined) ?? inv.rules[i]?.label;
  const [rule, setRule] = useState(-1);
  const [top, setTop] = useState(0);
  const hits = rule < 0 ? inv.hits : inv.hits.filter((h) => h[0] === rule);
  const [a, b] = windowRows(hits.length, top, ROW_H, 384);
  const cols = 'grid grid-cols-3 items-center gap-3 px-3 text-xs';
  useEffect(() => setTop(0), [rule]);
  return (
    <>
      <div className="mb-3 w-72"><Select label={t(C.H.rule)} value={rule} onChange={(e) => setRule(Number(e.target.value))}><option value={-1}>{t(C.UI.all)}</option>{inv.rules.map((r, i) => <option key={r.id} value={i}>{ruleLabel(i)}</option>)}</Select></div>
      <p role="status" className="mb-2 text-xs text-text-secondary">{num(hits.length)} {t(C.UI.results)}</p>
      <div className="overflow-x-auto rounded-surface border border-border bg-bg-secondary" dir="ltr">
        <div role="table" aria-rowcount={hits.length + 1} aria-label={t(C.TITLES.findings)} className="min-w-max">
          <div role="row" className={`${cols} h-10 bg-bg-tertiary font-semibold`}><span role="columnheader">{t(C.H.rule)}</span><span role="columnheader">{t(C.H.file)}</span><span role="columnheader">{t(C.H.line)}</span></div>
          <div key={rule} tabIndex={0} aria-label={t(C.TITLES.findings)} className="focus-ring h-96 overflow-y-auto" onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
            <div className="relative" style={{ height: hits.length * ROW_H }}>
              {hits.slice(a, b).map((h, k) => (
                <div role="row" aria-rowindex={a + k + 2} key={a + k} className={`${cols} absolute inset-x-0 border-b border-border`} style={{ height: ROW_H, transform: `translateY(${(a + k) * ROW_H}px)` }}>
                  <span role="cell">{ruleLabel(h[0]!)}</span><span role="cell" className="truncate font-mono" title={inv.files[h[1]!]}>{inv.files[h[1]!]}</span><span role="cell" className="tabular-nums">{h[2]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Migration({ t, num, lang }: Ctx) {
  const totals = ruleTotals(inv);
  const max = Math.max(1, ...totals);
  return (
    <>
      <p className="mb-3 text-text-secondary">{num(inv.scanned)} {t(C.H.scanned)}. <Mono>npm run ds:inventory</Mono></p>
      <Table caption={t(C.TITLES.migration)} head={[t(C.H.rule), t(C.H.count), t(C.H.share)]} rows={inv.rules.map((r, i) => [lang === 'fa' ? (C.RULE_LABELS_FA[r.id] ?? r.label) : r.label, num(totals[i] ?? 0), <div key="b" className="h-2 w-40 overflow-hidden rounded bg-bg-tertiary"><div className="h-full bg-accent" style={{ width: `${((totals[i] ?? 0) / max) * 100}%` }} /></div>])} />
    </>
  );
}

export const VIEWS: Record<C.SectionId, (ctx: Ctx) => JSX.Element> = {
  overview: Overview,
  foundations: Foundations,
  components: Components,
  findings: Findings,
  migration: Migration,
  patterns: ({ t }) => (
    <>
      <Table caption={t(C.TITLES.patterns)} head={[t(C.H.pattern), t(C.H.composed)]} rows={C.PATTERNS.map(([name, files]) => [<b key="n">{t(name)}</b>, <Mono key="f">{files.join(', ')}</Mono>])} />
      <H2>{t(C.H.decide)}</H2><Panel>{t(C.DECIDE)}</Panel>
    </>
  ),
  content: ({ t, lang }) => (
    <>
      <Grid>{C.RULES_COPY.map(([name, bad, good]) => <Panel key={name[0]} title={t(name)}><p className="border-s-2 border-danger ps-3 text-sm">{t(bad)}</p><p className="mt-2 border-s-2 border-success ps-3 text-sm">{t(good)}</p></Panel>)}</Grid>
      <H2>{t(C.H.formats)}</H2><Panel>{formatCurrency(1284.5, 'USD', undefined, lang)} · {formatDateTime('2026-12-19T16:42:00Z', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Chicago' }, lang)}</Panel>
      <H2>{t(C.H.glossary)}</H2><Table caption={t(C.H.glossary)} head={[t(C.H.term), t(C.H.definition)]} rows={C.GLOSSARY.map(([term, def]) => [<b key="t" dir="ltr">{term}</b>, t(def)])} />
    </>
  ),
  a11y: ({ t }) => <Table caption="WCAG 2.2 AA" head={[`${t(C.H.check)} (WCAG 2.2 AA)`, t(C.H.rule)]} rows={C.A11Y.map((r) => r.map(t))} />,
  anti: ({ t }) => <Grid>{C.ANTI.map((a) => <Panel key={a.name[0]} title={t(a.name)}><pre dir="ltr" className="overflow-x-auto border-s-2 border-danger ps-3 font-mono text-xs">{a.bad}</pre><pre dir="ltr" className="mt-2 overflow-x-auto border-s-2 border-success ps-3 font-mono text-xs">{a.good}</pre></Panel>)}</Grid>,
  process: ({ t }) => (
    <>
      <Grid>{C.PROCESS.map(([h, p]) => <Panel key={h![0]} title={t(h!)}>{t(p!)}</Panel>)}</Grid>
      <H2>{t(C.H.decisions)}</H2><Table caption={t(C.H.decisions)} head={[C.H.decision, C.H.reason, C.H.revisit].map(t)} rows={C.DECISIONS.map((r) => r.map(t))} />
    </>
  ),
  states: ({ t }) => <Table caption={t(C.TITLES.states)} head={[C.H.state, C.H.cause, C.H.next].map(t)} rows={C.STATES.map((r) => r.map(t))} />,
  risks: ({ t }) => <><Table caption={t(C.TITLES.risks)} head={[C.H.failure, C.H.chance, C.H.impact, C.H.prevention, C.H.signal].map(t)} rows={C.RISKS.map((r) => r.map(t))} /><p className="mt-2 text-xs text-text-secondary">{t(C.H.judgment)}</p></>,
  plan: ({ t }) => (
    <>
      <H2>{t(C.H.redline)}</H2><Table caption={t(C.H.redline)} head={[t(C.H.part), t(C.H.value)]} rows={C.SPECS.map(([p, v]) => [t(p), <Mono key="v">{v}</Mono>])} />
      <H2>{t(C.H.fileMap)}</H2><Table caption={t(C.H.fileMap)} head={[t(C.H.file), t(C.H.duty)]} rows={C.SOURCES.map(([f, d]) => [<Mono key="f">{f}</Mono>, t(d)])} />
      <H2>{t(C.H.rollout)}</H2><Grid>{C.ROLLOUT.map(([h, p]) => <Panel key={h![0]} title={t(h!)}>{t(p!)}</Panel>)}</Grid>
      <H2>{t(C.H.testPlan)}</H2><Table caption={t(C.H.testPlan)} head={[t(C.H.check), t(C.H.duty)]} rows={C.TEST_PLAN.map(([cmd, d]) => [<Mono key="c">{cmd}</Mono>, t(d)])} />
    </>
  ),
  scorecard: (ctx) => <ChecksTable {...ctx} />,
};
