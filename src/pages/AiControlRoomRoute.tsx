import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { fetchModuleState } from '@/lib/agentActionsApi';
import type { ModuleState } from '@/lib/agentActions';
import { createGovernanceApi } from '@/features/ai-governance/api';
import { useAiGovNamespace } from '@/i18n/aigovNamespace';
import { AiControlRoomPage } from './AiControlRoomPage';

export function AiControlRoomRoute() {
  useAiGovNamespace();
  const { t } = useTranslation('aigov');
  const { profile, teamMember, isOwner } = useAuth();
  const ownerId = (isOwner ? profile?.id : teamMember?.account_owner_id) ?? null;
  const api = useMemo(() => (ownerId ? createGovernanceApi(ownerId) : null), [ownerId]);
  const [state, setState] = useState<ModuleState | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    fetchModuleState().then(setState).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load, ownerId]);

  const body = () => {
    if (failed) return <EmptyStateError icon={ShieldCheck} title={t('state.errorTitle')} onRetry={load} />;
    if (!state || !api) return <SkeletonCardList count={3} />;
    if (!state.enabled || !state.canManage) {
      return <EmptyState variant="no-permission" title={t('state.disabledTitle')} description={t('state.disabledBody')} />;
    }
    return <AiControlRoomPage api={api} perms={{ approve: true, editRules: true, kill: true, viewAudit: true, viewWorkflows: true }} />;
  };
  return <DashboardLayout activeLabel="AI Control Room">{body()}</DashboardLayout>;
}
