import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { ResourceRail } from '@/components/resources/ResourceRail';
import { RevenueBand } from '@/components/resources/RevenueBand';
import { Input } from '@/components/ui/Input';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { readUnlock } from '@/lib/resourceLeads';
import {
  KIND_LABEL,
  KIND_PLURAL,
  filterResources,
  hubJsonLd,
  publishedResources,
  resourcePath,
} from '@/lib/resources';
import type { ResourceKind } from '@/lib/resources';

const KIND_ORDER: ResourceKind[] = ['calculator', 'template', 'ebook'];

export function ResourcesPage() {
  const resources = useMemo(() => publishedResources(), []);
  const [kind, setKind] = useState<'all' | ResourceKind>('all');
  const [query, setQuery] = useState('');
  const [unlocked] = useState(() => readUnlock());

  useSEO({
    title: 'Free Resources for Home Service Businesses — Vireek',
    description:
      'Free calculators, ready-to-use templates and guides for home service businesses: recover missed calls, follow up on estimates and book more jobs.',
    canonical: 'https://vireek.com/resources',
    jsonLd: hubJsonLd(resources),
  });

  const counts = useMemo(() => {
    const map = new Map<ResourceKind, number>();
    for (const r of resources) map.set(r.kind, (map.get(r.kind) ?? 0) + 1);
    return map;
  }, [resources]);

  const visible = useMemo(() => filterResources(resources, { kind, query }), [resources, kind, query]);
  const kinds = KIND_ORDER.filter((k) => (counts.get(k) ?? 0) > 0);
  const isFiltering = kind !== 'all' || query.trim().length > 0;

  const chipClass = (active: boolean) =>
    `focus-ring min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${
      active
        ? 'border-accent bg-accent/10 text-accent'
        : 'border-border bg-bg-secondary text-text-secondary hover:text-text-primary'
    }`;

  return (
    <>
      <Header />
      <main className="min-h-screen overflow-hidden bg-bg-primary pt-24">
        <section aria-labelledby="resources-h" className="px-6 pb-20 pt-10">
          <div className="mx-auto max-w-6xl">
            <BackButton />
            <h1 id="resources-h" className="mt-10 max-w-4xl text-balance text-4xl font-extrabold leading-tight tracking-tight text-text-primary sm:text-6xl">
              Free calculators and templates to win more of the jobs you already get calls for.
            </h1>
            <p className="mt-5 text-lg text-text-secondary">One email unlocks the whole library.</p>
            {unlocked && (
              <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-success">
                <CheckCircle2 size={16} aria-hidden="true" /> Library unlocked on this device
              </p>
            )}
            <div className="mt-14">
              <ResourceRail resources={resources} />
            </div>
          </div>
        </section>

        <RevenueBand />

        <section className="px-6 py-14 sm:py-20">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="-mx-6 overflow-x-auto px-6 lg:mx-0 lg:px-0">
                <div className="flex gap-2" role="group" aria-label="Filter by type">
                  <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')} className={chipClass(kind === 'all')}>
                    All ({resources.length})
                  </button>
                  {kinds.map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={chipClass(kind === k)}>
                      {KIND_PLURAL[k]} ({counts.get(k)})
                    </button>
                  ))}
                </div>
              </div>
              <div className="w-full lg:max-w-xs">
                <Input
                  type="search"
                  aria-label="Search resources"
                  placeholder="Search resources"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            <p className="sr-only" aria-live="polite">
              {visible.length} {visible.length === 1 ? 'resource' : 'resources'} shown
            </p>

            {resources.length === 0 ? (
              <div className="mt-16 text-center">
                <h2 className="text-xl font-semibold text-text-primary">Resources are on the way</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
                  We're preparing the first calculators and templates. Check back soon.
                </p>
              </div>
            ) : visible.length === 0 ? (
              <div className="mt-16 text-center">
                <h2 className="text-xl font-semibold text-text-primary">Nothing matches your search</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">Try a different word or clear the filters.</p>
                {isFiltering && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-5"
                    onClick={() => {
                      setKind('all');
                      setQuery('');
                    }}
                  >
                    <X size={14} aria-hidden="true" /> Clear filters
                  </Button>
                )}
              </div>
            ) : (
              <ul className="mt-10 border-t border-border">
                {visible.map((r) => (
                  <li key={r.slug} className="border-b border-border">
                    <Link
                      to={resourcePath(r.slug)}
                      className="focus-ring grid gap-2 px-3 py-6 hover:bg-bg-tertiary md:grid-cols-[1.1fr_1.4fr_auto] md:items-center md:gap-6"
                    >
                      <h2 className="text-lg font-bold text-text-primary">{r.title}</h2>
                      <p className="text-sm leading-relaxed text-text-secondary">{r.summary}</p>
                      <span className="text-sm font-semibold text-text-primary">
                        {KIND_LABEL[r.kind]} · {unlocked ? 'Unlocked' : 'Email required'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
