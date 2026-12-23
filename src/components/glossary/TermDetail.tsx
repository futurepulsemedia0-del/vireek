import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Link2 } from 'lucide-react';
import { getCategoryBySlug, type GlossaryTerm } from '@/lib/glossary';

const pill =
  'focus-ring inline-flex min-h-touch items-center gap-2 rounded-full border border-border bg-bg-secondary px-4 text-sm text-text-primary hover:border-accent disabled:cursor-not-allowed disabled:text-text-muted disabled:hover:border-border';

interface TermActionsProps {
  term: GlossaryTerm;
}

/** Copy-link button plus the term's own links. */
export function TermActions({ term }: TermActionsProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => setStatus('idle'), [term.slug]);
  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/glossary#${term.slug}`);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={copy} className={pill}>
        {status === 'copied' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Link2 aria-hidden="true" className="h-4 w-4" />}
        {status === 'copied' ? 'Link copied' : 'Copy link'}
      </button>
      {term.relatedLinks?.map((link) => (
        <Link key={link.href} to={link.href} className={pill}>
          {link.label}
        </Link>
      ))}
      <span role="status" className={status === 'failed' ? 'text-sm text-text-secondary' : 'sr-only'}>
        {status === 'failed' && 'Copying is blocked here. Use the address bar instead.'}
        {status === 'copied' && 'Link copied'}
      </span>
    </div>
  );
}

interface TermDetailProps {
  term: GlossaryTerm;
  related: GlossaryTerm[];
  previous?: GlossaryTerm;
  next?: GlossaryTerm;
  onSelect: (slug: string) => void;
}

/** Large reading panel, shown beside the list on wide screens. */
export function TermDetail({ term, related, previous, next, onSelect }: TermDetailProps) {
  return (
    <section aria-labelledby="glossary-detail-title" className="rounded-overlay border border-border bg-bg-secondary p-8 xl:p-10">
      <p className="inline-flex rounded-full bg-accent-subtle px-3 py-1 text-sm text-text-primary">
        {getCategoryBySlug(term.category)?.name}
      </p>
      <h2 id="glossary-detail-title" className="mt-4 break-words text-display-lg text-text-primary">
        {term.term}
      </h2>
      <p className="mt-5 max-w-prose text-copy-lg text-text-secondary">{term.definition}</p>
      <div className="mt-7">
        <TermActions term={term} />
      </div>

      {related.length > 0 && (
        <div className="mt-8 border-t border-border pt-6">
          <h3 className="text-sm font-semibold text-text-primary">In the same category</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {related.map((item) => (
              <li key={item.slug}>
                <button type="button" onClick={() => onSelect(item.slug)} className={pill}>
                  {item.term}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-8 flex justify-between gap-3">
        <button type="button" className={pill} disabled={!previous} onClick={() => previous && onSelect(previous.slug)}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
          Previous term
        </button>
        <button type="button" className={pill} disabled={!next} onClick={() => next && onSelect(next.slug)}>
          Next term
          <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </section>
  );
}
