// The whole route table of support.vireek.com: help home, articles, help 404.
import { useEffect } from 'react';
import { Route, Routes, useLocation, useParams } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { HelpArticlePage } from '@/pages/HelpArticlePage';
import { HelpCenterPage } from '@/pages/HelpCenterPage';
import { getHelpArticle } from '@/lib/helpArticles';
import { PUBLIC_HOST } from '@/lib/hosts';

function ArticleOrSitePage({ go }: { go: (url: string) => void }) {
  const { slug = '' } = useParams();
  const { pathname, search, hash, key } = useLocation();
  // An in-app link such as /pricing belongs to the main site. A first load was already routed by the Worker.
  const leaveTo = !getHelpArticle(slug) && key !== 'default' ? `https://${PUBLIC_HOST}${pathname}${search}${hash}` : null;

  useEffect(() => {
    if (leaveTo) go(leaveTo);
  }, [leaveTo, go]);

  return leaveTo ? <RouteFallback variant="app" immediate /> : <HelpArticlePage />;
}

export function SupportHostRoutes({ go }: { go: (url: string) => void }) {
  return (
    <Routes>
      <Route path="/" element={<HelpCenterPage />} />
      <Route path="/:slug" element={<ArticleOrSitePage go={go} />} />
      {/* No slug param here, so the article page renders its "not found" state. */}
      <Route path="*" element={<HelpArticlePage />} />
    </Routes>
  );
}
