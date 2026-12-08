import { useCallback, useEffect, useMemo, useState } from 'react';
import { PhoneForwarded } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { ForwardingConfigPanel } from '@/components/phoneIntegrations/ForwardingConfigPanel';
import { ForwardingGuidePanel } from '@/components/phoneIntegrations/ForwardingGuidePanel';
import { useAuth } from '@/contexts/AuthContext';
import { usePhoneIntegrationsT } from '@/i18n/phoneIntegrationsNamespace';
import { draftFromRow, draftIssues, errorKeyFor, guideFor, handoffTarget, type Draft, type IntegrationRow, type PhoneVendor } from '@/lib/phoneIntegrations';
import { PhoneIntegrationApiError, fetchIntegrations, removeIntegration, saveIntegration } from '@/lib/phoneIntegrationsApi';
import { fetchVireekNumbers } from '@/lib/voiceResilienceApi';

const PAGE = 'Phone Integrations';

export function PhoneIntegrationsPage() {
  const { t } = usePhoneIntegrationsT();
  const { profile, teamMember, isOwner, permissions, loading: authLoading, profileLoading } = useAuth();
  const ownerId = (isOwner ? profile?.id : teamMember?.account_owner_id) ?? null;
  const canAccess = isOwner || permissions.can_edit_business_profile;

  const [load, setLoad] = useState<'loading' | 'error' | 'ready'>('loading');
  const [rows, setRows] = useState<IntegrationRow[]>([]);
  const [numbers, setNumbers] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(() => draftFromRow(undefined, 'generic'));
  const [showIssues, setShowIssues] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const refresh = useCallback(async () => {
    if (!ownerId) return;
    setLoad('loading');
    try {
      const [list, nums] = await Promise.all([fetchIntegrations(), fetchVireekNumbers(ownerId).catch(() => [] as string[])]);
      setRows(list);
      setNumbers(nums);
      setDraft((d) => draftFromRow(list.find((r) => r.vendor === d.vendor), d.vendor));
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, [ownerId]);

  useEffect(() => { if (canAccess && ownerId) void refresh(); }, [canAccess, ownerId, refresh]);

  const saved = useMemo(() => rows.find((r) => r.vendor === draft.vendor) ?? null, [rows, draft.vendor]);
  const issues = useMemo(() => draftIssues(draft), [draft]);
  const steps = useMemo(() => guideFor(draft), [draft]);

  const onVendor = (v: PhoneVendor) => {
    setDraft(draftFromRow(rows.find((r) => r.vendor === v), v));
    setShowIssues(false);
    setMessage(null);
  };

  const fail = (e: unknown) => {
    const key = e instanceof PhoneIntegrationApiError ? errorKeyFor(e.message, e.status) : errorKeyFor(undefined, undefined);
    setMessage({ tone: 'error', text: t(key) });
  };

  const onSave = async () => {
    setShowIssues(true);
    if (issues.length > 0) { setMessage({ tone: 'error', text: t('errors.invalid') }); return; }
    setBusy(true);
    setMessage(null);
    try {
      const { integration } = await saveIntegration(draft, 'configured');
      setRows((rs) => [...rs.filter((r) => r.vendor !== integration.vendor), integration]);
      setShowIssues(false);
      setMessage({ tone: 'ok', text: t('messages.saved') });
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const onRemove = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await removeIntegration(draft.vendor);
      setRows((rs) => rs.filter((r) => r.vendor !== draft.vendor));
      setDraft(draftFromRow(undefined, draft.vendor));
      setMessage({ tone: 'ok', text: t('messages.removed') });
    } catch (e) { fail(e); } finally { setBusy(false); setConfirmRemove(false); }
  };

  if (authLoading || profileLoading) return <DashboardLayout activeLabel={PAGE}><SkeletonCardList count={2} rows={2} /></DashboardLayout>;
  if (!canAccess) {
    return (
      <DashboardLayout activeLabel={PAGE}>
        <div className="mx-auto max-w-xl py-16 text-center" role="alert">
          <h1 className="text-lg font-semibold text-text-primary">{t('page.noAccessTitle')}</h1>
          <p className="mt-2 text-sm text-text-secondary">{t('page.noAccessBody')}</p>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout activeLabel={PAGE}>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <header>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-text-primary"><PhoneForwarded size={22} aria-hidden="true" className="text-accent" /> {t('page.title')}</h1>
          <p className="mt-1 text-sm text-text-secondary">{t('page.subtitle')}</p>
        </header>

        {load === 'loading' && <SkeletonCardList count={2} rows={3} />}
        {load === 'error' && <EmptyStateError icon={PhoneForwarded} title={t('page.loadError')} onRetry={() => void refresh()} />}
        {load === 'ready' && (
          <>
            <ForwardingConfigPanel t={t} draft={draft} issues={showIssues ? issues : []} numbers={numbers} savedStatus={saved?.status ?? null} busy={busy} message={message}
              onVendor={onVendor} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} onSave={() => void onSave()} onRemove={() => setConfirmRemove(true)} />
            <ForwardingGuidePanel t={t} steps={steps} target={issues.length === 0 ? handoffTarget(draft) : ''} />
          </>
        )}
      </div>
      <ConfirmDialog open={confirmRemove} title={t('remove.title')} description={t('remove.body')} confirmLabel={t('remove.confirm')}
        onConfirm={() => void onRemove()} onCancel={() => setConfirmRemove(false)} />
    </DashboardLayout>
  );
}
