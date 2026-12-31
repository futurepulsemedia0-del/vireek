import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { ThemeSegmentedControl } from '@/components/ThemeSegmentedControl';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { useTheme } from '@/contexts/ThemeContext';
import { STUDIO_NS } from '@/components/sarah-studio/i18n';
import { ComponentsSection } from '@/components/sarah-studio/ComponentsSection';
import {
  AnalyticsSection, ChecksSection, ContentSection, DecisionsSection, MotionSection, OverviewSection, PerformanceSection, TrustSection,
} from '@/components/sarah-studio/sections';

const NAV = ['overview', 'components', 'content', 'analytics', 'trust', 'motion', 'performance', 'decisions', 'checks'] as const;

function goTo(id: string) {
  const heading = document.getElementById(`studio-${id}`);
  heading?.scrollIntoView?.({ block: 'start' });
  heading?.focus({ preventScroll: true });
}

/** /dashboard/sarah/studio (staff only): the Sarah Studio design spec, generated from this repository. */
export function SarahStudioSpecPage() {
  const { t, i18n } = useTranslation(STUDIO_NS);
  const { language, setLanguage } = useAccessibility();
  const { theme } = useTheme();
  const [mobile, setMobile] = useState(false);
  const revision = `${theme}|${i18n.language}|${mobile}`;

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label={t('theme')}><ThemeSegmentedControl layout="inline" /></div>
      <div role="group" aria-label={t('language')} className="flex gap-1">
        {(['en', 'fa'] as const).map((code) => (
          <Button key={code} size="xs" variant={language === code ? 'primary' : 'secondary'} aria-pressed={language === code} onClick={() => setLanguage(code)}>
            {code.toUpperCase()}
          </Button>
        ))}
      </div>
      <div role="group" aria-label={t('frame')} className="flex gap-1">
        {[false, true].map((value) => (
          <Button key={String(value)} size="xs" variant={mobile === value ? 'primary' : 'secondary'} aria-pressed={mobile === value} onClick={() => setMobile(value)}>
            {t(value ? 'mobile' : 'desktop')}
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <DashboardLayout activeLabel="Sarah Knowledge">
      <div id="sarah-studio-root" className={`mx-auto w-full px-4 py-6 ${mobile ? 'max-w-[390px]' : 'max-w-6xl'}`}>
        <PageHeader title={t('title')} context={t('context')} controls={controls} />
        <div className={`mt-6 grid min-w-0 gap-6 ${mobile ? 'grid-cols-1' : 'lg:grid-cols-[13rem_minmax(0,1fr)]'}`}>
          <nav aria-label={t('sections')} className={`flex flex-wrap gap-1 ${mobile ? '' : 'lg:sticky lg:top-20 lg:flex-col lg:self-start'}`}>
            {NAV.map((id) => (
              <button key={id} type="button" onClick={() => goTo(id)} className="focus-ring min-h-[44px] rounded-control px-3 text-start text-sm text-text-secondary hover:bg-bg-tertiary">
                {t(`nav.${id}`)}
              </button>
            ))}
          </nav>
          <div className="min-w-0">
            <OverviewSection theme={theme === 'dark' ? 'dark' : 'light'} />
            <ComponentsSection revision={revision} />
            <ContentSection />
            <AnalyticsSection />
            <TrustSection />
            <MotionSection />
            <PerformanceSection />
            <DecisionsSection />
            <ChecksSection revision={revision} />
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
