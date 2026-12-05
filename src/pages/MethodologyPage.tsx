/**
 * Public methodology paper — /methodology/outcome-verification
 * Source of truth: docs/methodology/outcome-verification.md (bundled as text at build time).
 * Renders parsed data as React text nodes only; the PDF is built in the browser from the same parsed data.
 */
import { Fragment, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { useSEO } from '@/lib/seo';
import { parseMethodology, methodologyFilename, type Block, type Inline } from '@/lib/methodology/markdown';
import RAW from '../../docs/methodology/outcome-verification.md?raw';

function Inl({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => p.kind === 'bold' ? <strong key={i} className="font-semibold text-text-primary">{p.text}</strong>
        : p.kind === 'code' ? <code key={i} className="rounded bg-bg-secondary px-1 py-0.5 text-[0.85em]">{p.text}</code>
        : <Fragment key={i}>{p.text}</Fragment>)}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case 'h1': return null; // the page title is rendered once in the header
    case 'h2': return <h2 id={b.id} className="pt-4 text-2xl font-semibold text-text-primary"><Inl parts={b.inline} /></h2>;
    case 'p': return <p className="text-text-secondary"><Inl parts={b.inline} /></p>;
    case 'ul': return <ul className="list-disc space-y-2 ps-6 text-text-secondary">{b.items.map((it, i) => <li key={i}><Inl parts={it} /></li>)}</ul>;
    case 'ol': return <ol className="list-decimal space-y-2 ps-6 text-text-secondary">{b.items.map((it, i) => <li key={i}><Inl parts={it} /></li>)}</ol>;
    case 'table':
      return (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
          <table className="w-full border-collapse text-start text-sm text-text-secondary">
            <thead><tr>{b.head.map((h, i) => <th key={i} scope="col" className="border-b border-border px-3 py-2 text-start font-semibold text-text-primary"><Inl parts={h} /></th>)}</tr></thead>
            <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci} className="border-b border-border px-3 py-2 align-top"><Inl parts={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
  }
}

export function MethodologyPage() {
  const { t } = useTranslation();
  const doc = useMemo(() => parseMethodology(RAW), []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const version = doc.meta.version ?? '0.0.0';
  const draft = (doc.meta.status ?? 'DRAFT').toUpperCase() !== 'PUBLISHED';
  const histId = (doc.blocks.find((b) => b.type === 'h2' && /version history/i.test(b.id.replace(/-/g, ' '))) as { id: string } | undefined)?.id ?? '';
  const title = doc.meta.title ?? 'How Vireek verifies a booked job';
  useSEO({
    title: `${title} (methodology) | Vireek`,
    description: 'Definitions, evidence types, Proof Ledger design, limits and known biases of how Vireek verifies a booked job.',
    canonical: 'https://vireek.com/methodology/outcome-verification',
  });

  const download = async () => {
    setBusy(true); setFailed(false);
    try {
      const { buildMethodologyPdf } = await import('@/lib/methodology/pdf');
      buildMethodologyPdf(doc).save(methodologyFilename(version));
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-20 pt-32">
        <article className="mx-auto max-w-3xl space-y-5 text-text-primary">
          <header className="space-y-3">
            <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-text-secondary">
              {t('methodology.version', 'Version {{v}}', { v: version })} · {draft ? t('methodology.draft', 'Draft, not yet approved') : t('methodology.published', 'Published')}
              {' · '}<a className="text-accent underline" href={`#${histId}`}>{t('methodology.history', 'Version history')}</a>
            </p>
            {draft && <p role="note" className="rounded-lg border border-border bg-bg-secondary p-3 text-sm text-text-secondary">{t('methodology.draftNote', 'This paper is a draft. Numbers are placeholders until approved, and nothing here is an audit result.')}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => void download()} disabled={busy}><Download className="h-4 w-4" aria-hidden="true" />{busy ? t('methodology.preparing', 'Preparing PDF…') : t('methodology.pdf', 'Download PDF')}</Button>
              {failed && <span role="alert" className="text-sm text-text-secondary">{t('methodology.pdfFailed', 'Could not create the PDF. Please try again.')}</span>}
            </div>
          </header>
          {doc.blocks.map((b, i) => <BlockView key={i} b={b} />)}
          <p className="pt-4"><Link className="text-accent underline" to="/how-we-verify">{t('methodology.back', 'Back to How we verify a job')}</Link></p>
        </article>
      </main>
      <Footer />
    </>
  );
}
