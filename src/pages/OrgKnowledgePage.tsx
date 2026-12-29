/** Playbooks & org knowledge — /dashboard/org-knowledge */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { EMPTY_DATA, loadOrgKnowledge, reviewCapture, type OrgKnowledgeData } from '@/lib/orgKnowledge/data';
import { mountOrgKnowledge } from '@/lib/orgKnowledge/engine';
import { fetchSopReader } from '@/lib/sop';
export function OrgKnowledgePage() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { toggleTheme } = useTheme();
  const { toast } = useToast();
  const { profile, teamMember } = useAuth();
  const isOwner = !teamMember?.account_owner_id;
  const ownerId = teamMember?.account_owner_id ?? profile?.id;
  const host = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<OrgKnowledgeData>(EMPTY_DATA);
  const [status, setStatus] = useState<'ok' | 'loading' | 'error' | 'offline'>('loading');

  const load = useCallback(async () => {
    if (!ownerId) return;
    try {
      setData(await loadOrgKnowledge(ownerId));
      setStatus('ok');
    } catch {
      setStatus(navigator.onLine ? 'error' : 'offline');
    }
  }, [ownerId]);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const node = document.createElement('div');
    el.replaceChildren(node);
    const syncTheme = () => {
      node.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    };
    syncTheme();
    const watcher = new MutationObserver(syncTheme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const abort = new AbortController();
    const fa = i18n.language?.startsWith('fa');
    mountOrgKnowledge(node.attachShadow({ mode: 'open' }), data, {
      status,
      lang: fa ? 'fa' : 'en',
      owner: isOwner,
      company: profile?.company_name ?? undefined,
      loadSteps: async (id) =>
        ((await fetchSopReader(id)).body_md ?? '')
          .split('\n')
          .flatMap((line) => line.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)/)?.[1] ?? []),
      signal: abort.signal,
      onReview: (id, approve) =>
        void reviewCapture(id, approve)
          .then(() => toast(fa ? (approve ? 'تأیید شد' : 'رد شد') : approve ? 'Approved' : 'Dismissed', 'success'))
          .catch(() => toast(fa ? 'ثبت بازبینی انجام نشد' : 'Could not save the review', 'error'))
          .finally(() => void load()),
      onOpenSop: (id) => navigate(id ? `/dashboard/sop-library?sop=${encodeURIComponent(id)}` : '/dashboard/sop-library'),
      onLang: (lang) => void i18n.changeLanguage(lang),
      onTheme: toggleTheme,
      onRetry: () => void load(),
    });
    return () => {
      abort.abort();
      watcher.disconnect();
    };
  }, [data, status, isOwner, i18n, i18n.language, navigate, toggleTheme, toast, load, profile?.company_name]);

  return (
    <DashboardLayout activeLabel="Org Knowledge">
      <div ref={host} />
    </DashboardLayout>
  );
}
