import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { SurveyTemplateEditor } from '@/components/surveys/SurveyTemplateEditor';
import { useRealtimeSubscription } from '@/lib/realtime';
import { createTemplate, updateTemplate } from '@/lib/surveysApi';
import { describeSurveyError, type SurveyTemplate, type SurveyTemplateInput } from '@/lib/surveys';
import { CaseConflictError, fetchCxData, patchCase, type CasePatch, type CxData } from '@/lib/customerExperienceApi';
import { deskRows, type CxCase } from '@/lib/customerExperience';
import { useCxT } from '@/i18n/customerExperienceNamespace';
import { DeskView } from '@/components/customerExperience/DeskView';
import { RootView } from '@/components/customerExperience/RootView';
import { PulseView, ResponsesView, SurveyView, TechsView, WarrantyView } from '@/components/customerExperience/OtherViews';
import { Empty, type Cx } from '@/components/customerExperience/shared';
import '@/components/customerExperience/customerExperience.css';

const TABS = ['desk', 'root', 'warranty', 'survey', 'pulse', 'techs', 'data'] as const;
type Tab = (typeof TABS)[number];
const KEYS: Record<string, Tab> = { d: 'desk', r: 'root', w: 'warranty', s: 'survey', p: 'pulse', t: 'techs', a: 'data' };
/** Data sources each tab cannot work without. */
const NEEDS: Record<Tab, (keyof CxData['failed'])[]> = {
  desk: ['cases'], root: ['callbacks'], warranty: ['claims'], survey: ['templates'], pulse: ['invitations'], techs: ['invitations'], data: ['invitations'],
};

export function CustomerExperiencePage() {
  const { user, isOwner, permissions, profile, teamMember } = useAuth();
  const { toast } = useToast();
  const { t, lang } = useCxT();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'desk';
  const setTab = useCallback((x: Tab) => setParams(x === 'desk' ? {} : { tab: x }, { replace: true }), [setParams]);

  // Same bar as the database (identity_is_manager).
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = (isOwner ? profile?.id : teamMember?.account_owner_id) ?? null;

  const [data, setData] = useState<CxData | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncedAt, setSyncedAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ template: SurveyTemplate | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState(false);

  const request = useRef(0);
  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    const id = ++request.current;
    setLoading(true);
    try {
      const next = await fetchCxData(ownerId);
      if (id !== request.current) return;
      setData(next); setError(false); setSyncedAt(Date.now()); setNow(Date.now());
    } catch {
      if (id === request.current) setError(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [ownerId, canAccess]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const timer = useRef<ReturnType<typeof setTimeout>>();
  const refreshSoon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => void load(), 600); }, [load]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const realtime = { event: '*' as const, filter: ownerId ? `user_id=eq.${ownerId}` : undefined, onChange: refreshSoon, enabled: !!ownerId && canAccess };
  useRealtimeSubscription({ ...realtime, channelName: `cx-cases-${ownerId ?? 'anon'}`, table: 'survey_recovery_cases' });
  useRealtimeSubscription({ ...realtime, channelName: `cx-invitations-${ownerId ?? 'anon'}`, table: 'survey_invitations' });

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    const net = () => setOnline(navigator.onLine);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    return () => { clearInterval(clock); window.removeEventListener('online', net); window.removeEventListener('offline', net); };
  }, []);

  const goAt = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setHelp(false); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea,[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (goAt.current && Date.now() - goAt.current < 1200) {
        goAt.current = 0;
        if (KEYS[key]) { e.preventDefault(); setTab(KEYS[key]); return; }
      }
      if (key === 'g') goAt.current = Date.now();
      else if (e.key === '?') setHelp(true);
      else if (tab === 'desk' && e.key === '/') { e.preventDefault(); document.getElementById('cx-search')?.focus(); }
      else if (tab === 'desk' && data && (key === 'j' || key === 'k')) {
        const rows = deskRows(data.cases, 'all', '', 'sla', Date.now());
        const i = Math.max(0, rows.findIndex((c) => c.id === selectedId));
        const next = rows[Math.min(rows.length - 1, Math.max(0, i + (key === 'j' ? 1 : -1)))];
        if (next) setSelectedId(next.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, data, selectedId, setTab]);

  const save = useCallback(async (c: CxCase, patch: CasePatch) => {
    if (!ownerId) return false;
    try {
      const updated = await patchCase(ownerId, c, patch);
      setData((d) => d && { ...d, cases: d.cases.map((x) => (x.id === updated.id ? updated : x)) });
      toast(t('saved'), 'success');
      return true;
    } catch (e) {
      const conflict = e instanceof CaseConflictError;
      toast(t(conflict ? 'conflict' : (e as { code?: string }).code === '42501' ? 'denied' : 'failed'), 'error');
      if (conflict) void load();
      return false;
    }
  }, [ownerId, toast, t, load]);

  const saveTemplate = async (input: SurveyTemplateInput) => {
    if (!ownerId || !editor) return;
    setSaving(true);
    try {
      if (editor.template) await updateTemplate(ownerId, editor.template.id, input);
      else await createTemplate(ownerId, input);
      setEditor(null);
      toast(t('saved'), 'success');
      await load();
    } catch (e) {
      toast(describeSurveyError(e), 'error');
    } finally {
      setSaving(false);
    }
  };
  const patchTemplate = async (tpl: SurveyTemplate, patch: Partial<SurveyTemplateInput>) => {
    if (!ownerId) return;
    try { await updateTemplate(ownerId, tpl.id, patch); toast(t('saved'), 'success'); await load(); }
    catch (e) { toast(describeSurveyError(e), 'error'); }
  };

  const invitationById = useMemo(() => new Map((data?.invitations ?? []).map((i) => [i.id, i])), [data]);

  if (!canAccess) {
    return (
      <DashboardLayout activeLabel="Customer Experience">
        <div className="cx"><Empty title={t('noAccess')} body={t('noAccessB')} /></div>
      </DashboardLayout>
    );
  }

  const cx: Cx | null = data && ownerId && user ? {
    t: t as Cx['t'], data, now, ownerId, isOwner, invitationById, userId: user.id,
    num: (v, digits = 0) => new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(v),
    money: (cents) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100),
    date: (d, options) => new Intl.DateTimeFormat(lang, options ?? { dateStyle: 'medium' }).format(new Date(d)),
  } : null;

  const notices = [
    !online && ['warn', t('offline')],
    data && (error || now - syncedAt > 3_600_000) && ['warn', t('stale')],
    data && Object.keys(data.failed).length > 0 && ['warn', t('partial')],
  ].filter(Boolean) as [string, string][];

  const view = () => {
    if (!cx) return null;
    if (NEEDS[tab].some((k) => cx.data.failed[k])) return <Empty title={t('secErr')} action={<button type="button" className="cx-btn" onClick={() => void load()}>{t('retry')}</button>} />;
    if (tab === 'desk') return <DeskView cx={cx} selectedId={selectedId} onSelect={setSelectedId} save={save} />;
    if (tab === 'root') return <RootView cx={cx} notify={(ok) => toast(t(ok ? 'fixed' : 'failed'), ok ? 'success' : 'error')} />;
    if (tab === 'warranty') return <WarrantyView cx={cx} />;
    if (tab === 'survey') return <SurveyView cx={cx} onEdit={(template) => setEditor({ template })} onPatch={patchTemplate} />;
    if (tab === 'pulse') return <PulseView cx={cx} />;
    if (tab === 'techs') return <TechsView cx={cx} />;
    return <ResponsesView cx={cx} />;
  };

  return (
    <DashboardLayout activeLabel="Customer Experience">
      <div className="cx">
        <div className="cx-hz" style={{ justifyContent: 'space-between' }}>
          <h1>{t('title')}</h1>
          <div className="cx-hz">
            <button type="button" className="cx-btn" onClick={() => setHelp((v) => !v)} aria-expanded={help} aria-label={t('keys')}>?</button>
            <button type="button" className="cx-btn" disabled={loading} onClick={() => void load()}>{t('refresh')}</button>
          </div>
        </div>
        <p className="cx-lead">{t('lead')}</p>
        {help && <div className="cx-ban cx-info" role="note">{t('keysB')}</div>}
        <div className="cx-tabs" role="tablist">
          {TABS.map((x) => <button key={x} type="button" role="tab" id={`cx-tab-${x}`} aria-controls="cx-panel" aria-selected={tab === x} className="cx-tab" onClick={() => setTab(x)}>{t(`tab.${x}`)}</button>)}
        </div>
        {notices.map(([kind, text]) => <div key={text} className={`cx-ban cx-${kind}`} role="status">{text}</div>)}
        <div id="cx-panel" role="tabpanel" aria-labelledby={`cx-tab-${tab}`} aria-busy={loading}>
          {cx ? view() : error ? (
            <Empty title={t('errT')} body={t('errB')} action={<button type="button" className="cx-btn" onClick={() => void load()}>{t('retry')}</button>} />
          ) : (
            <div className="cx-card cx-stack" style={{ minHeight: 360 }}>{Array.from({ length: 6 }, (_, i) => <div key={i} className="cx-sk" style={{ height: i ? 40 : 24, width: i ? '100%' : '40%' }} />)}</div>
          )}
        </div>
      </div>
      {editor && (
        <SurveyTemplateEditor open template={editor.template} initialType="nps" saving={saving} onSave={saveTemplate} onClose={() => setEditor(null)} />
      )}
    </DashboardLayout>
  );
}
