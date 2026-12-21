import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { DocsHeaderBar, DocsLayout, DocsPager } from '@/components/developers/DocsChrome';
import { WebhookCatalog } from '@/components/developers/WebhookCatalog';
import { useSEO } from '@/lib/seo';

export function DeveloperWebhooksPage() {
  useSEO({
    title: 'Webhooks: Events, Payloads, Signatures and Retries | Vireek',
    description:
      'Every Vireek webhook event with a sample payload, how to verify signatures, and how delivery retries work.',
    canonical: 'https://vireek.com/developers/webhooks',
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <DocsHeaderBar sourceFile="src/pages/DeveloperWebhooksPage.tsx" />
        <DocsLayout toc={[{ id: 'reference', label: 'Events and delivery' }]}>
          <article className="mx-auto max-w-4xl px-6 py-10">
            <h1 className="text-4xl font-extrabold tracking-tight text-text-primary">Webhooks</h1>
            <p className="mt-4 max-w-2xl leading-7 text-text-secondary">
              Vireek sends an HTTP request to your endpoint when something happens. Verify the
              signature before trusting it, reply quickly, and expect the same delivery more than
              once.
            </p>
            <section id="reference" aria-label="Events and delivery" className="mt-8 scroll-mt-28">
              <WebhookCatalog />
            </section>
          </article>
          <DocsPager />
        </DocsLayout>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
