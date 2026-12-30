import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { GovernanceApi, GovPerms } from '../features/ai-governance/types';
import { useGovernance } from '../features/ai-governance/useGovernance';
import { ApprovalInbox } from '../features/ai-governance/components/ApprovalInbox';
import { AuditTable } from '../features/ai-governance/components/AuditTable';
import { BudgetMeter } from '../features/ai-governance/components/BudgetMeter';
import { KillSwitch } from '../features/ai-governance/components/KillSwitch';
import { PermissionMatrix } from '../features/ai-governance/components/PermissionMatrix';
import { Section } from '../features/ai-governance/components/Section';
import { WorkflowHealth } from '../features/ai-governance/components/WorkflowHealth';
import { card, cx, focusRing, useNow } from '../features/ai-governance/ui';

type Tab = 'today' | 'rules' | 'audit' | 'workflows' | 'transparency';
interface Props { api: GovernanceApi; perms: GovPerms }

export function AiControlRoomPage({ api, perms }: Props) {
  const { t, i18n } = useTranslation('aigov');
  const g = useGovernance(api); const now = useNow();
  const tabs: Tab[] = ['today',
    ...(perms.approve || perms.editRules ? (['rules'] as Tab[]) : []),
    ...(perms.viewAudit ? (['audit'] as Tab[]) : []),
    ...(perms.viewWorkflows ? (['workflows'] as Tab[]) : []),
    'transparency'];
  const [tab, setTab] = useState<Tab>('today');
  const active: Tab = tabs.includes(tab) ? tab : 'today';
  const listRef = useRef<HTMLDivElement>(null);

  const onKey = (e: KeyboardEvent) => {
    const rtl = i18n.dir() === 'rtl';
    const i = tabs.indexOf(active);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
      : e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? (i + 1) % tabs.length
      : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? (i - 1 + tabs.length) % tabs.length : -1;
    if (next < 0) return;
    e.preventDefault(); const target = tabs[next]; if (!target) return;
    setTab(target);
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${target}"]`)?.focus();
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4 text-[rgb(var(--text-primary))] sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t('page.title')}</h1>
        <Section s={g.kill}>{(on) => <KillSwitch on={on} canUse={perms.kill} onSet={g.setKill} />}</Section>
      </header>
      {g.actionError && <p role="alert" className="text-sm text-[rgb(var(--danger-text))]">{t(`state.actionError.${g.actionError}`)}</p>}

      <div ref={listRef} role="tablist" aria-label={t('page.title')} className="flex gap-2 overflow-x-auto" onKeyDown={onKey}>
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} data-tab={k} aria-selected={active === k} aria-controls={`panel-${k}`}
            tabIndex={active === k ? 0 : -1} onClick={() => setTab(k)}
            className={cx('min-h-11 shrink-0 rounded-[8px] border px-4 text-sm font-medium', focusRing,
              active === k ? 'border-[rgb(var(--cta-text))] bg-[rgb(var(--cta-subtle))] text-[rgb(var(--cta-text))]' : 'border-[rgb(var(--border-default))]')}>
            {t(`page.tabs.${k}`)}
          </button>))}
      </div>

      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`} tabIndex={0} className={cx('space-y-4', focusRing)}>
        {active === 'today' && (<>
          <Section s={g.budget}>{(b) => <BudgetMeter b={b} />}</Section>
          <Section s={g.queue}>{(q) => <ApprovalInbox items={q} canDecide={perms.approve} now={now} last={g.last} onDecide={g.decide} onUndo={g.undo} />}</Section>
        </>)}
        {active === 'rules' && (<>
          <Section s={g.budget}>{(b) => <BudgetMeter b={b} />}</Section>
          <Section s={g.policies}>{(p) => <PermissionMatrix policies={p} entries={g.audit.data} canEdit={perms.editRules} now={now} onChange={g.setPolicy} />}</Section>
        </>)}
        {active === 'audit' && <Section s={g.audit}>{(a) => <AuditTable entries={a} />}</Section>}
        {active === 'workflows' && (
          <Section s={g.workflows}>{(w) => (
            <WorkflowHealth items={w} canEdit={perms.editRules}
              onSimulate={(id) => api.simulateWorkflow(id)} />)}</Section>)}
        {active === 'transparency' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {(['does', 'donts'] as const).map((k) => (
              <section key={k} className={card}>
                <h2 className="mb-2 text-base font-semibold">{t(`transparency.${k}Title`)}</h2>
                <ul className="list-disc space-y-1 ps-5">
                  {(t(`transparency.${k}`, { returnObjects: true }) as string[]).map((s) => <li key={s}>{s}</li>)}
                </ul>
              </section>))}
          </div>)}
      </div>
      <p className="text-xs text-[rgb(var(--text-muted))]">{t('page.warn')}</p>
    </div>
  );
}
export default AiControlRoomPage;
