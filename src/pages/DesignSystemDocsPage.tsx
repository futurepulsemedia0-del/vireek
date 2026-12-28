import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/lib/format';
import { DashboardLayout } from '@/components/DashboardNav';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PageHeader } from '@/components/ui/PageHeader';
import { SECTIONS, TITLES, UI, type L, type SectionId } from '@/dsdocs/content';
import { readPalettes } from '@/dsdocs/palette';
import { DevPanel, VIEWS } from '@/dsdocs/sections';

/** Mirrors the `.dark` class that ThemeContext sets on <html>. */
function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const el = document.documentElement;
    const observer = new MutationObserver(() => setDark(el.classList.contains('dark')));
    observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

export function DesignSystemDocsPage() {
  const { i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [dev, setDev] = useState(false);
  const dark = useIsDark();
  const [palettes, setPalettes] = useState(readPalettes);
  useEffect(() => setPalettes(readPalettes()), [dark]);
  const fa = i18n.language?.startsWith('fa');
  const raw = params.get('section');
  const section: SectionId = SECTIONS.includes(raw as SectionId) ? (raw as SectionId) : 'overview';
  const t = (l: L) => l[fa ? 1 : 0];
  const ctx = { t, lang: fa ? ('fa' as const) : ('en' as const), q, setQ, palettes, theme: dark ? ('dark' as const) : ('light' as const), num: (n: number) => formatNumber(n, undefined, fa ? 'fa' : 'en') };
  const View = VIEWS[section];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.altKey && e.code === 'KeyD') {
        e.preventDefault();
        setDev((v) => !v);
      } else if (e.key === 'Escape') setDev(false);
      else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !el.closest('input,textarea,select,[contenteditable="true"]')) {
        e.preventDefault();
        setParams({ section: 'components' });
        requestAnimationFrame(() => document.getElementById('ds-search')?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setParams]);

  return (
    <DashboardLayout activeLabel="Design System">
      <div className="mx-auto w-full max-w-6xl px-4 py-6" dir={fa ? 'rtl' : undefined}>
        <PageHeader title={t(UI.title)} context={t(TITLES[section])} controls={<><ThemeToggle /><LanguageSwitcher /></>} />
        <nav aria-label={t(UI.sections)} className="mb-6 flex flex-wrap gap-1 border-b border-border pb-3">
          {SECTIONS.map((id) => (
            <Link key={id} to={`?section=${id}`} aria-current={id === section ? 'page' : undefined}
              className={`focus-ring inline-flex min-h-11 items-center rounded-full px-3 text-sm ${id === section ? 'bg-accent-subtle font-semibold text-accent-text' : 'text-text-secondary hover:bg-bg-tertiary'}`}>
              {t(TITLES[id])}
            </Link>
          ))}
        </nav>
        <View key={section} {...ctx} />
        {dev && <DevPanel {...ctx} onClose={() => setDev(false)} />}
      </div>
    </DashboardLayout>
  );
}
