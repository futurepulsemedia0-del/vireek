import { Fragment, type ReactNode } from 'react';
import { SectionBar } from '@/components/reading/SectionBar';
import { Link } from 'react-router-dom';
import type { LegalDoc } from '@/lib/legalDocs';

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
const SAFE_HREF = /^(\/[A-Za-z0-9\-_/#?=&.]*|mailto:[^\s]+|https:\/\/[^\s]+)$/;

/** Minimal, XSS-safe inline renderer: **bold** and [label](href). Everything else is plain text. */
export function renderInline(text: string): ReactNode {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="text-text-primary">{part.slice(2, -2)}</strong>;
    }
    const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (m) {
      const [, label, href] = m;
      if (!SAFE_HREF.test(href)) return <Fragment key={i}>{label}</Fragment>;
      const cls = 'font-medium text-accent underline-offset-2 hover:underline focus-ring rounded';
      return href.startsWith('/') ? (
        <Link key={i} to={href} className={cls}>{label}</Link>
      ) : (
        <a key={i} href={href} className={cls} {...(href.startsWith('https:') ? { rel: 'noopener noreferrer' } : {})}>{label}</a>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

export function LegalDocument({ doc }: { doc: LegalDoc }) {
  return (
    <section className="py-12 md:py-16">
      <div className="mx-auto max-w-7xl px-6">
        <header className="vk-reading mb-12">
          <h1 className="text-4xl font-bold tracking-tight text-text-primary md:text-5xl">{doc.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-text-secondary">{doc.summary}</p>
          <p className="mt-3 text-sm text-text-secondary">Last updated: {formatDate(doc.updated)}</p>
        </header>

        <SectionBar sections={doc.sections} />
        <div className="vk-reading">
          <div className="min-w-0">
            {doc.sections.map((s, i) => (
              <div key={s.id} className="mt-14 first:mt-0">
                <h2 id={s.id} className="scroll-mt-24 text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
                  <a href={`#${s.id}`} className="group flex items-baseline gap-3">
                    <span className="text-accent">{i + 1}.</span>
                    {s.title}
                    <span aria-hidden="true" className="ml-1 text-base font-normal text-text-secondary/0 transition-colors group-hover:text-graphic-muted">#</span>
                  </a>
                </h2>
                <div className="mt-4 space-y-[1.2em] text-[1.0625rem] leading-[1.58] text-text-primary">
                  {s.paragraphs?.map((p, j) => <p key={j}>{renderInline(p)}</p>)}
                  {s.bullets && (
                    <ul className="ml-1 space-y-2">
                      {s.bullets.map((b, j) => <li key={j}>• {renderInline(b)}</li>)}
                    </ul>
                  )}
                  {s.callout && (
                    <div className="rounded-2xl border-2 border-accent/40 bg-accent/[0.04] p-5 md:p-6">
                      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">{s.callout.label}</p>
                      <p className="mt-2">{renderInline(s.callout.text)}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}

            <aside aria-labelledby="related-heading" className="mt-16 rounded-2xl border border-border bg-bg-secondary p-6">
              <h2 id="related-heading" className="text-sm font-semibold uppercase tracking-[0.18em] text-text-secondary">Related</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {doc.related.map((r) => (
                  <li key={r.href}>
                    <Link to={r.href} className="font-medium text-accent underline-offset-2 hover:underline focus-ring rounded">{r.label} &rarr;</Link>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-text-secondary">
                This document is provided for transparency and is not legal advice. See the <Link to="/terms" className="underline">Terms of Service</Link> for the binding agreement.
              </p>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
