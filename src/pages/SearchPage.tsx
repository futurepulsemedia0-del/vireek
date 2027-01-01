import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { SearchExperience } from '@/components/search/SearchExperience';
import { useSEO } from '@/lib/seo';

export function SearchPage() {
  useSEO({
    title: 'Search | Vireek',
    description: 'Search Vireek docs, help articles, blog posts and integrations.',
    canonical: 'https://vireek.com/search',
  });

  return (
    <>
      <Header />
      <SearchExperience />
      <Footer />
    </>
  );
}
