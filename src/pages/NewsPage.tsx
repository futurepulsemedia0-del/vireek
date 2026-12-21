import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { useSEO } from '@/lib/seo';
import { allNews } from '@/lib/news';

export function NewsPage() {
  useSEO({
    title: 'News: Launches and Announcements | Vireek',
    description: 'Product launches, company news and partnerships from Vireek.',
    canonical: 'https://vireek.com/news',
  });
  const items = allNews();

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-20 pt-32">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-4xl font-extrabold text-text-primary">News</h1>
          <p className="mt-3 text-text-secondary">
            Writing about us? See the{' '}
            <Link to="/press" className="focus-ring rounded font-semibold text-accent">
              press page
            </Link>
            .
          </p>
          {items.length === 0 && <p className="mt-10 text-text-secondary">No announcements yet.</p>}
          <ol className="mt-8 divide-y divide-border">
            {items.map((n) => (
              <li key={`${n.date}|${n.title}`} className="py-6">
                <p className="text-sm text-text-secondary">
                  {n.date}, {n.kind}
                </p>
                <h2 className="mt-1 text-xl font-bold text-text-primary">
                  {n.href ? (
                    <Link to={n.href} className="focus-ring rounded hover:underline">
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                </h2>
                <p className="mt-2 leading-7 text-text-secondary">{n.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </main>
      <Footer />
    </>
  );
}
