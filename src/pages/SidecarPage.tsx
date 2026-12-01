/**
 * Sidecar Mode — /dashboard/sidecar
 * Keep your current system (ServiceTitan / Jobber / Housecall Pro / QuickBooks) and add Vireek's cash-conversion
 * tools next to it. READ-ONLY toward the other system. Data: src/lib/sidecarApi.ts · Logic: src/lib/sidecar ·
 * DB: supabase/migrations/20290401000000_sidecar_mode.sql · Functions: sidecar-api, sidecar-full-export.
 */
import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { DataControls } from '@/components/sidecar/DataControls';
import { ImportWizard } from '@/components/sidecar/ImportWizard';
import { ParallelReport } from '@/components/sidecar/ParallelReport';
import { ReviewQueue } from '@/components/sidecar/ReviewQueue';
import { SourcesPanel } from '@/components/sidecar/SourcesPanel';
import { useOnline } from '@/components/sidecar/shared';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { fetchSidecarEnabled, fetchSources, type ExternalSource } from '@/lib/sidecarApi';

type Tab = 'overview' | 'import' | 'review' | 'report' | 'data';
const TABS: Tab[] = ['overview', 'import', 'review', 'report', 'data'];

export function SidecarPage() {
  const { t } = useSidecarT();
  const online = useOnline();
  const [tab, setTab] = useState<Tab>('overview');
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [sources, setSources] = useState<ExternalSource[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<'load' | 'forbidden' | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const on = await fetchSidecarEnabled();
      setEnabled(on);
      const list = on ? await fetchSources() : [];
      setSources(list);
      setSelectedId((cur) => (cur && list.some((s) => s.id === cur) ? cur : (list.find((s) => s.status !== 'disconnected')?.id ?? null)));
    } catch (e) {
      setError((e as { code?: string }).code === 'forbidden' ? 'forbidden' : 'load');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const target = TABS[(next + TABS.length) % TABS.length] as Tab;
    setTab(target);
    document.getElementById(`sc-tab-${target}`)?.focus();
  };

  const body = () => {
    if (error === 'forbidden') return <EmptyState variant="no-permission" title={t('page.noPermissionTitle')} description={t('page.noPermissionBody')} />;
    if (error) return <EmptyState variant="load-failed" title={t('page.loadFailed')} action={{ label: t('page.retry'), onClick: () => void load() }} />;
    if (enabled === null || sources === null) return <SkeletonCardList count={2} />;
    if (!enabled) return (
      <div className="space-y-6">
        <EmptyState icon={ArrowRightLeft} title={t('page.disabledTitle')} description={t('page.disabledBody')} />
        <DataControls sources={[]} onChanged={load} />
      </div>
    );
    const current = sources.find((s) => s.id === selectedId) ?? null;
    const needSource = <EmptyState compact title={t('page.needSource')} />;
    return (
      <div className="space-y-6">
        <div role="tablist" aria-label={t('tabs.label')} className="flex flex-wrap gap-1 border-b border-border">
          {TABS.map((k, i) => (
            <button
              key={k}
              id={`sc-tab-${k}`}
              role="tab"
              type="button"
              aria-selected={tab === k}
              aria-controls={`sc-panel-${k}`}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
              onKeyDown={(e) => onKey(e, i)}
              className={`focus-ring min-h-[44px] px-4 py-2 text-sm font-medium ${tab === k ? 'border-b-2 border-text-primary text-text-primary' : 'text-text-secondary'}`}
            >
              {t(`tabs.${k}`)}
            </button>
          ))}
        </div>
        <div id={`sc-panel-${tab}`} role="tabpanel" aria-labelledby={`sc-tab-${tab}`}>
          {tab === 'overview' && <SourcesPanel sources={sources} selectedId={selectedId} onSelect={setSelectedId} onChanged={load} />}
          {tab === 'import' && <ImportWizard sources={sources} initialSourceId={selectedId} />}
          {tab === 'review' && (current ? <ReviewQueue sourceId={current.id} /> : needSource)}
          {tab === 'report' && (current ? <ParallelReport sourceId={current.id} /> : needSource)}
          {tab === 'data' && <DataControls sources={sources} onChanged={load} />}
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <header>
          <h1 className="text-2xl font-semibold text-text-primary">{t('page.title')}</h1>
          <p className="text-sm text-text-secondary">{t('page.subtitle')}</p>
          <p className="mt-1 text-xs text-text-secondary">{t('page.readOnly')}</p>
        </header>
        {!online && <p role="status" className="rounded-control border border-border p-3 text-sm text-text-primary">{t('page.offline')}</p>}
        {body()}
      </div>
    </DashboardLayout>
  );
}
