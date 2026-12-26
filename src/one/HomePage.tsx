import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ToolList } from './ToolList';

export function HomePage() {
  const { t } = useTranslation('one');
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <h1 className="text-page-title">{t('home')}</h1>
      <p className="mb-6 mt-1 text-sm text-text-secondary">{t('homeIntro')}</p>
      <ToolList
        variant="grid"
        renderItem={(path, title) => (
          <Link to={path} className="focus-ring block rounded-control px-3 py-2 text-sm hover:bg-bg-tertiary">
            <span dir="ltr">{title}</span>
          </Link>
        )}
      />
    </main>
  );
}
