import { useMemo, useState } from 'react';
import { Handshake, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { DesignPartnerFlagsPanel } from '@/components/staff/DesignPartnerFlagsPanel';
import { DesignPartnerFormPanel } from '@/components/staff/DesignPartnerFormPanel';
import { ErrorState, Pill, SelectField, Stat, formatDate, useLoader } from '@/components/vehicles/shared';
import { useToast } from '@/contexts/ToastContext';
import { deletePartner, listPartners } from '@/lib/designPartnersApi';
import {
  AGREEMENT_LABEL, CADENCE_LABEL, DESIGN_PARTNER_STATUSES, STATUS_LABEL, STATUS_TONE, describeFeedback, filterPartners, partnerLabel, summarisePartners,
  type DesignPartner, type DesignPartnerStatus,
} from '@/lib/designPartners';
import { useSEO } from '@/lib/seo';

function SEO() {
  useSEO({
    title: 'Design Partners — Staff',
    description: 'Internal: design partners, feedback cadence and early-access feature grants.',
    canonical: 'https://vireek.com/staff/design-partners',
  });
  return null;
}

type FormState = null | { mode: 'create' } | { mode: 'edit'; partner: DesignPartner };

export function DesignPartnersPage() {
  const { toast } = useToast();
  const partners = useLoader(listPartners, 'design-partners');

  const [formState, setFormState] = useState<FormState>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DesignPartner | null>(null);
  const [status, setStatus] = useState<DesignPartnerStatus | 'all' | 'open'>('open');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => partners.data ?? [], [partners.data]);
  const summary = useMemo(() => summarisePartners(rows), [rows]);
  const visible = useMemo(() => filterPartners(rows, status, search), [rows, status, search]);

  const onSaved = () => { setFormState(null); void partners.reload(); };

  const onDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      await deletePartner(target.id);
      toast(`${partnerLabel(target)} deleted.`, 'success');
      if (selectedId === target.id) setSelectedId(null);
      await partners.reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete the partner.', 'error');
    }
  };

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-6 pb-20 pt-28">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Handshake className="text-accent" size={22} aria-hidden="true" />
              <h1 className="text-2xl font-bold tracking-tight text-text-primary">Design Partners</h1>
            </div>
            <Button size="sm" onClick={() => { setFormState({ mode: 'create' }); setSelectedId(null); }} disabled={formState?.mode === 'create'}><Plus size={16} /> New partner</Button>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            Customers who get early access in exchange for regular feedback. Access is granted per feature and ends automatically when a partner stops being active. Policy and commitments: <code className="text-xs">docs/product/design-partners.md</code>.
          </p>

          {formState && (
            <div className="mt-6">
              <DesignPartnerFormPanel
                key={formState.mode === 'edit' ? formState.partner.id : 'new'}
                partner={formState.mode === 'edit' ? formState.partner : null}
                onSaved={onSaved}
                onCancel={() => setFormState(null)}
              />
            </div>
          )}

          {partners.loading && !partners.data ? (
            <div className="mt-6"><SkeletonCardList count={3} rows={3} /></div>
          ) : partners.error && !partners.data ? (
            <div className="mt-6"><ErrorState message={partners.error} onRetry={partners.reload} /></div>
          ) : rows.length === 0 ? (
            formState ? null : (
              <div className="mt-6">
                <EmptyState icon={Handshake} title="No design partners yet" description="Register a prospect to start. Nobody gets early access until they are active, linked to an account and have a signed agreement." action={{ label: 'New partner', onClick: () => setFormState({ mode: 'create' }) }} />
              </div>
            )
          ) : (
            <>
              {partners.error && (
                <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                  <span>Couldn't refresh: {partners.error}</span>
                  <Button size="sm" variant="ghost" onClick={partners.reload}>Retry</Button>
                </div>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Active partners" value={`${summary.active} of ${summary.total}`} />
                <Stat label="Feedback overdue" value={summary.overdue} tone={summary.overdue > 0 ? 'danger' : 'neutral'} hint="Active partners past their date" />
                <Stat label="Flag grants" value={summary.grants} hint="Features partners can see today" />
                <Stat label="Awaiting agreement" value={summary.awaitingAgreement} tone={summary.awaitingAgreement > 0 ? 'warning' : 'neutral'} hint="Prospects and invited" />
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
                <Input label="Search" icon={Search} placeholder="Label, company, email, area" value={search} onChange={(e) => setSearch(e.target.value)} />
                <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as DesignPartnerStatus | 'all' | 'open')}>
                  <option value="open">Open (not finished)</option>
                  <option value="all">All statuses</option>
                  {DESIGN_PARTNER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </SelectField>
              </div>

              <div className="mt-4">
                {visible.length === 0 ? (
                  <EmptyState icon={Search} title="No partners match" description="Try a different search or status." action={{ label: 'Clear filters', onClick: () => { setSearch(''); setStatus('all'); } }} />
                ) : (
                  <ul className="space-y-4">
                    {visible.map((p) => {
                      const feedback = describeFeedback(p);
                      const open = selectedId === p.id;
                      return (
                        <li key={p.id} className="rounded-2xl border border-border bg-bg-secondary p-4 sm:p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="break-words text-base font-semibold text-text-primary">{partnerLabel(p)}</h2>
                                <Pill tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Pill>
                                <Pill tone={p.agreement_status === 'signed' ? 'success' : 'neutral'}>{AGREEMENT_LABEL[p.agreement_status]}</Pill>
                                <Pill tone={feedback.tone}>{feedback.label}</Pill>
                              </div>
                              <p className="mt-0.5 break-all text-xs text-text-secondary">
                                {p.tenant_id ? `${p.company_name ?? p.tenant_email ?? 'Linked account'}${p.plan ? ` · ${p.plan}` : ''}` : 'No account linked yet'}
                                {p.started_on ? ` · started ${formatDate(p.started_on)}` : ''}
                                {p.ended_on ? ` · ended ${formatDate(p.ended_on)}` : ''}
                                {` · ${CADENCE_LABEL[p.feedback_cadence].toLowerCase()} feedback`}
                              </p>
                              {(p.segment || p.focus_areas.length > 0) && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {p.segment && <Pill tone="info">{p.segment}</Pill>}
                                  {p.focus_areas.map((a) => <Pill key={a} tone="neutral">{a}</Pill>)}
                                </div>
                              )}
                            </div>
                            <p className="text-sm text-text-secondary"><span className="text-lg font-bold text-text-primary">{p.flag_grants}</span> flag{p.flag_grants === 1 ? '' : 's'} granted</p>
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" onClick={() => setSelectedId(open ? null : p.id)} aria-expanded={open}>{open ? 'Hide access & history' : 'Access & history'}</Button>
                            <Button size="sm" variant="ghost" onClick={() => { setFormState({ mode: 'edit', partner: p }); window.scrollTo?.({ top: 0 }); }}><Pencil size={16} /> Edit</Button>
                            <Button size="sm" variant="ghost" onClick={() => setPendingDelete(p)} aria-label={`Delete ${partnerLabel(p)}`}><Trash2 size={16} /></Button>
                          </div>

                          {open && <DesignPartnerFlagsPanel partner={p} onChanged={partners.reload} />}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete ? partnerLabel(pendingDelete) : 'this partner'}?`}
        description={`This removes the partner record${pendingDelete && pendingDelete.flag_grants > 0 ? ` and takes back its ${pendingDelete.flag_grants} flag grant${pendingDelete.flag_grants === 1 ? '' : 's'} immediately` : ''}. The customer’s account and data are not touched. A deletion entry stays in the history.`}
        confirmLabel="Delete partner"
        onConfirm={onDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
