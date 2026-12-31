import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { STUDIO_NS } from './i18n';

export function Section({ id, lead, children }: { id: string; lead?: string; children: ReactNode }) {
  const { t } = useTranslation(STUDIO_NS);
  return (
    <section aria-labelledby={`studio-${id}`} className="mb-12 min-w-0 scroll-mt-24">
      <h2 id={`studio-${id}`} tabIndex={-1} className="focus-ring mb-2 font-display text-2xl text-text-primary">{t(`nav.${id}`)}</h2>
      {lead && <p className="mb-4 max-w-prose text-sm text-text-secondary">{lead}</p>}
      {children}
    </section>
  );
}

export const panel = 'rounded-surface border border-border bg-bg-secondary p-4';

export function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 mt-6 text-base font-semibold text-text-primary">{children}</h3>;
}

export function SpecTable({ caption, head, rows }: { caption: string; head: string[]; rows: Array<{ key: string; cells: ReactNode[] }> }) {
  return (
    <div className="max-h-[32rem] overflow-auto rounded-surface border border-border bg-bg-secondary" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col" className="sticky top-0 border-b border-border bg-bg-secondary p-2 text-start text-xs font-semibold text-text-secondary">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>{r.cells.map((c, i) => <td key={i} className="border-b border-border p-2 align-top text-text-primary">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Renders a live component and reads its computed geometry: redlines can never drift from the code. */
export function Specimen({ name, selector, states, revision, children }: { name: string; selector: string; states: string; revision: string; children: ReactNode }) {
  const { t } = useTranslation(STUDIO_NS);
  const ref = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Array<[string, string]>>([]);

  useEffect(() => {
    // One frame later, so theme, language and frame changes are already applied.
    const frame = requestAnimationFrame(() => {
      const el = ref.current?.querySelector<HTMLElement>(selector);
      if (!el) return setRows([]);
      const s = getComputedStyle(el);
      setRows([
        ['height', `${Math.round(el.getBoundingClientRect().height)}px`],
        ['padding', s.paddingInlineStart || s.paddingLeft || '0px'],
        ['radius', s.borderTopLeftRadius || '0px'],
        ['font', `${s.fontSize} / ${s.fontWeight}`],
        ['border', s.borderTopWidth || '0px'],
      ]);
    });
    return () => cancelAnimationFrame(frame);
  }, [selector, revision]);

  return (
    <article className={`${panel} mb-4`}>
      <h3 className="mb-3 text-base font-semibold text-text-primary">{name}</h3>
      <div ref={ref} className="flex flex-wrap items-start gap-3">{children}</div>
      <p className="mb-2 mt-3 text-xs text-text-muted">{t('states')}: <span dir="ltr">{states}</span></p>
      <SpecTable
        caption={name}
        head={[t('property'), t('value')]}
        rows={rows.map(([k, v]) => ({ key: k, cells: [t(`red.${k}`), <code dir="ltr" className="font-mono text-xs">{v}</code>] }))}
      />
    </article>
  );
}
