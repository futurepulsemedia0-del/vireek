import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SkeletonCardList } from '@/components/Skeleton';
import { ErrorState, Pill, Section, SelectField, formatDateTime, useLoader } from '@/components/vehicles/shared';
import { useToast } from '@/contexts/ToastContext';
import { grantFlag, listGrantableFlags, listPartnerAudit, listPartnerFlags, revokeFlag } from '@/lib/designPartnersApi';
import { describeAuditEntry, describeGrant, grantBlockedReason, type DesignPartner, type PartnerFlag } from '@/lib/designPartners';

interface Props {
  partner: DesignPartner;
  /** Reload the partner list (the grant count changes). */
  onChanged: () => void;
}

export function DesignPartnerFlagsPanel({ partner, onChanged }: Props) {
  const { toast } = useToast();
  const granted = useLoader(() => listPartnerFlags(partner.id), `${partner.id}:flags`);
  const catalog = useLoader(listGrantableFlags, 'grantable-flags');
  const audit = useLoader(() => listPartnerAudit(partner.id), `${partner.id}:${partner.updated_at}:${partner.flag_grants}`);

  const [choice, setChoice] = useState('');
  const [granting, setGranting] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<PartnerFlag | null>(null);

  const grantedIds = useMemo(() => new Set((granted.data ?? []).map((f) => f.flag_id)), [granted.data]);
  const options = useMemo(() => (catalog.data ?? []).map((f) => ({ flag: f, blocked: grantBlockedReason(partner, f, grantedIds.has(f.id)) })), [catalog.data, partner, grantedIds]);
  const canGrantAny = partner.status === 'active' && partner.tenant_id !== null;

  const refresh = () => { void granted.reload(); void audit.reload(); onChanged(); };

  const grant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!choice || granting) return;
    const flag = catalog.data?.find((f) => f.id === choice);
    setGranting(true);
    try {
      await grantFlag(partner.id, choice);
      toast(`${flag?.key ?? 'Flag'} granted.`, 'success');
      setChoice('');
      refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not grant the flag.', 'error');
    } finally {
      setGranting(false);
    }
  };

  const revoke = async () => {
    const target = pendingRevoke;
    setPendingRevoke(null);
    if (!target) return;
    try {
      const removed = await revokeFlag(partner.id, target.flag_id);
      toast(removed ? `${target.flag_key} revoked.` : `${target.flag_key}: grant released. The override was left alone.`, 'success');
      refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not revoke the flag.', 'error');
    }
  };

  return (
    <div className="mt-4 space-y-4 border-t border-border pt-4">
      <Section title="Feature access">
        {!canGrantAny && (
          <p className="mb-3 text-sm text-text-secondary">
            {partner.tenant_id === null ? 'Link an account to this partner before granting flags.' : 'Flags can only be granted while the partner is active.'}
          </p>
        )}

        <form onSubmit={grant} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <SelectField label="Grant a flag" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={!canGrantAny || catalog.loading}>
              <option value="">{catalog.loading ? 'Loading flags…' : 'Choose a flag'}</option>
              {options.map(({ flag, blocked }) => (
                <option key={flag.id} value={flag.id} disabled={blocked !== null}>
                  {flag.name} ({flag.key}){blocked ? ` — ${blocked}` : ''}
                </option>
              ))}
            </SelectField>
          </div>
          <Button type="submit" size="sm" disabled={!choice || !canGrantAny || granting}>{granting ? 'Granting…' : 'Grant'}</Button>
        </form>
        {catalog.error && <p role="alert" className="mt-2 text-xs text-danger">{catalog.error}</p>}
        <p className="mt-2 text-xs text-text-secondary">Grants write a per-account override. They bypass rollout and targeting but never the master switch, and they end automatically when the partner leaves “Active”.</p>

        <div className="mt-4">
          {granted.loading && !granted.data ? (
            <SkeletonCardList count={1} rows={2} />
          ) : granted.error && !granted.data ? (
            <ErrorState message={granted.error} onRetry={granted.reload} />
          ) : (granted.data ?? []).length === 0 ? (
            <p className="text-sm text-text-secondary">No flags granted yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {(granted.data ?? []).map((f) => {
                const d = describeGrant(f);
                return (
                  <li key={f.flag_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words text-sm font-medium text-text-primary">{f.flag_name}</span>
                        <Pill tone={d.tone}>{d.label}</Pill>
                      </div>
                      <p className="break-all font-mono text-xs text-text-secondary">{f.flag_key}</p>
                      <p className="mt-0.5 text-xs text-text-secondary">{d.detail} Granted {formatDateTime(f.granted_at)}.</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setPendingRevoke(f)} aria-label={`Revoke ${f.flag_key}`}>{f.override_is_programme ? 'Revoke' : 'Release'}</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Section>

      <Section title="History">
        {audit.loading && !audit.data ? (
          <SkeletonCardList count={1} rows={2} />
        ) : audit.error && !audit.data ? (
          <ErrorState message={audit.error} onRetry={audit.reload} />
        ) : (audit.data ?? []).length === 0 ? (
          <p className="text-sm text-text-secondary">No history yet.</p>
        ) : (
          <ol className="space-y-2">
            {(audit.data ?? []).map((a) => (
              <li key={a.id} className="text-sm text-text-primary">
                {describeAuditEntry(a)}
                <span className="block text-xs text-text-secondary">{formatDateTime(a.created_at)}{a.actor_email ? ` · ${a.actor_email}` : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <ConfirmDialog
        open={pendingRevoke !== null}
        title={`${pendingRevoke?.override_is_programme ? 'Revoke' : 'Release'} ${pendingRevoke?.flag_key ?? 'this flag'}?`}
        description={pendingRevoke?.override_is_programme
          ? 'The partner loses access to this feature immediately.'
          : 'A person edited this override after the grant, so it is left as it is. Only the grant record is removed.'}
        confirmLabel={pendingRevoke?.override_is_programme ? 'Revoke' : 'Release'}
        onCancel={() => setPendingRevoke(null)}
        onConfirm={revoke}
      />
    </div>
  );
}
