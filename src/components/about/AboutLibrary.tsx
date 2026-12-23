import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import type { DeepBlock, DeepContentData } from '@/lib/deepContent/types';

function Block({ block }: { block: DeepBlock }) {
  switch (block.kind) {
    case 'p':
      return <p>{block.text}</p>;
    case 'list':
      return (
        <ul className="list-disc space-y-2 ps-6">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className="list-decimal space-y-4 ps-6">
          {block.items.map((step) => (
            <li key={step.title}>
              <strong className="block font-semibold text-text-primary">{step.title}</strong>
              {step.text}
            </li>
          ))}
        </ol>
      );
    case 'callout':
      return (
        <aside className="rounded-inset bg-bg-tertiary p-5">
          <p className="font-semibold text-text-primary">{block.title}</p>
          <p className="mt-2">{block.text}</p>
        </aside>
      );
    case 'table':
      return (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={block.caption}>
          <table className="w-full min-w-[32rem] border-collapse text-start text-sm">
            <caption className="pb-3 text-start font-semibold text-text-primary">{block.caption}</caption>
            <thead>
              <tr>
                {block.headers.map((h) => (
                  <th key={h} scope="col" className="border-b border-border-strong py-3 pe-4 text-start text-text-primary">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.join('|')} className="border-b border-border">
                  {row.map((cell, i) =>
                    i === 0 ? (
                      <th key={i} scope="row" className="py-3 pe-4 text-start align-top font-medium text-text-primary">{cell}</th>
                    ) : (
                      <td key={i} className="py-3 pe-4 align-top">{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
}

function Row({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <details id={id} className="group scroll-mt-28 border-b border-border">
      <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-5 [&::-webkit-details-marker]:hidden">
        <h3 className="text-lg font-semibold text-text-primary">{title}</h3>
        <Plus size={18} aria-hidden="true" className="shrink-0 group-open:rotate-45" />
      </summary>
      <div className="space-y-5 pb-8 leading-8 text-text-secondary">{children}</div>
    </details>
  );
}

/** The long-form reference content, folded so the page stays calm. Deep links open their row. */
export function AboutLibrary({ data }: { data: DeepContentData }) {
  const { hash } = useLocation();

  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.scrollIntoView?.({ block: 'start' });
    }
  }, [hash]);

  return (
    <section aria-labelledby="about-library-title" className="px-6 py-16 md:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 border-t border-border-strong pt-10 lg:grid-cols-[1fr_1.65fr]">
        <header>
          <h2 id="about-library-title" className="font-sans text-3xl font-semibold tracking-tight text-text-primary">
            The details, in plain language
          </h2>
          <p className="mt-4 max-w-sm text-text-secondary">{data.intro}</p>
          {data.related && (
            <ul className="mt-6 flex flex-wrap gap-x-5">
              {data.related.map((r) => (
                <li key={r.href}>
                  <Link to={r.href} className="focus-ring inline-flex min-h-11 items-center text-text-primary underline underline-offset-4">
                    {r.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </header>
        <div className="min-w-0">
          {data.sections.map((s) => (
            <Row key={s.id} id={`about-${s.id}`} title={s.title}>
              {s.blocks.map((block, i) => (
                <Block key={i} block={block} />
              ))}
            </Row>
          ))}
          {data.faqs?.map((f, i) => (
            <Row key={f.q} id={`about-faq-${i + 1}`} title={f.q}>
              <p>{f.a}</p>
            </Row>
          ))}
        </div>
      </div>
    </section>
  );
}
