import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { buildSetupSteps, isSetupFinished, summarizeSetup, type SetupStepKey } from '@/lib/accountHealth';
import { fetchDeadDeliveryIds, type AccountSnapshot } from '@/lib/accountHealthApi';
import { getIntegrationHealth } from '@/lib/integrationRecovery';
import { replayDelivery } from '@/lib/webhookDeliveriesApi';
import { evaluateHealth } from '@/lib/settings/health';
import { getEntry } from '@/lib/settings/registry';
import type { UsageSnapshot } from '@/lib/usageLimits';
import { ACCOUNT_HEALTH_NS } from '@/i18n/accountHealthNamespace';
import { ProgressRing, SarahOrb, StateMark, type MarkTone } from './marks';

interface Props {
  snapshot: AccountSnapshot;
  ownerId: string;
  isOwner: boolean;
  usage: UsageSnapshot | null;
  onRefresh: () => void;
}

export function HomePanel({ snapshot, ownerId, isOwner, usage, onRefresh }: Props) {
  const steps = buildSetupSteps(snapshot.signals);
  return (
    <div className="space-y-4">
      <SarahCard snapshot={snapshot} />
      {isSetupFinished(steps) ? (
        <Health snapshot={snapshot} ownerId={ownerId} isOwner={isOwner} usage={usage} onRefresh={onRefresh} />
      ) : (
        <Setup snapshot={snapshot} />
      )}
    </div>
  );
}

function SarahCard({ snapshot }: { snapshot: AccountSnapshot }) {
  const { t } = useTranslation(ACCOUNT_HEALTH_NS);
  const { phoneNumbers, callsLast7Days } = snapshot;
  return (
    <Card padding="sm" interactive={false} className="flex items-center gap-4">
      <SarahOrb />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-text-primary">
          {phoneNumbers === null ? t('sarah.title') : phoneNumbers > 0 ? t('sarah.connected') : t('sarah.noNumber')}
        </p>
        {callsLast7Days !== null && <p className="text-xs text-text-secondary">{t('sarah.calls', { count: callsLast7Days })}</p>}
      </div>
    </Card>
  );
}

function Setup({ snapshot }: { snapshot: AccountSnapshot }) {
  const { t } = useTranslation(ACCOUNT_HEALTH_NS);
  const steps = buildSetupSteps(snapshot.signals);
  const sum = summarizeSetup(steps);
  const name = (k: SetupStepKey) => t(`steps.${k}`);
  return (
    <>
      <Card padding="md" interactive={false} className="flex flex-wrap items-center gap-6">
        <ProgressRing done={sum.done} total={sum.total} label={t('setup.progress', { done: sum.done, total: sum.total })} />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-text-primary">{t('setup.title')}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {sum.next ? t('setup.left', { count: sum.minutesLeft }) : t('setup.unknown')}
          </p>
          {sum.next && (
            <ButtonLink to={sum.next.href} size="sm" className="mt-3">
              {t('setup.continue', { step: name(sum.next.key) })}
            </ButtonLink>
          )}
        </div>
      </Card>
      <Card padding="none" interactive={false}>
        <ol className="divide-y divide-border">
          {steps.map((s) => (
            <li key={s.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-primary">{name(s.key)}</p>
                <p className="text-xs text-text-secondary">{t(`stepHelp.${s.key}`)}</p>
              </div>
              <div className="flex items-center gap-3">
                <StateMark
                  tone={s.state === 'done' ? 'ok' : s.state === 'todo' ? 'pending' : 'warn'}
                  label={s.state === 'done' ? t('state.done') : s.state === 'todo' ? t('state.minutes', { count: s.minutes }) : t('state.unchecked')}
                />
                {s.state !== 'done' && (
                  <ButtonLink to={s.href} size="sm" variant="secondary" aria-label={t('setup.open', { step: name(s.key) })}>
                    {t('setup.openShort')}
                  </ButtonLink>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

interface Line {
  key: string;
  tone: MarkTone;
  state: string;
  name: string;
  detail: string;
  href: string;
  action: string;
}

function Health({ snapshot, ownerId, isOwner, usage, onRefresh }: Props) {
  const { t } = useTranslation(ACCOUNT_HEALTH_NS);
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const { broken, integrations, webhooks, imports, passkeys, mfa, apiKeys, signals } = snapshot;

  const secured = passkeys === null || mfa === null ? undefined : mfa || passkeys > 0;
  const recommendations = evaluateHealth({
    hoursConfigured: signals.openDays === null ? undefined : signals.openDays > 0,
    mfaOrPasskeyEnabled: secured,
    apiKeys: (apiKeys ?? [])
      .filter((k) => !k.revoked_at)
      .map((k) => ({ id: k.id, createdAt: k.created_at, lastUsedAt: k.last_used_at })),
  });

  const replay = async () => {
    setConfirming(false);
    setReplaying(true);
    let ok = 0;
    let failed = 0;
    try {
      // One at a time: the server re-checks rights and audits every replay.
      for (const id of await fetchDeadDeliveryIds(ownerId)) {
        try {
          await replayDelivery(id);
          ok += 1;
        } catch {
          failed += 1;
        }
      }
      toast(failed ? t('replay.partial', { ok, failed }) : t('replay.done', { count: ok }), failed ? 'error' : 'success');
    } catch {
      toast(t('replay.error'), 'error');
    } finally {
      setReplaying(false);
      onRefresh();
    }
  };

  const unchecked = t('state.unchecked');
  const lines: Line[] = [];
  const connected = integrations?.filter((i) => i.status === 'connected').length ?? 0;
  lines.push({
    key: 'connections',
    name: t('rows.connections'),
    href: '/dashboard/integrations',
    action: t('actions.manage'),
    ...(broken === null
      ? { tone: 'warn' as const, state: unchecked, detail: t('detail.retry') }
      : broken.length
        ? { tone: 'bad' as const, state: t('state.needsFix', { count: broken.length }), detail: t('detail.connected', { count: connected }) }
        : connected
          ? { tone: 'ok' as const, state: t('state.healthy'), detail: t('detail.connected', { count: connected }) }
          : { tone: 'pending' as const, state: t('state.notSet'), detail: t('detail.noConnections') }),
  });
  if (isOwner) {
    lines.push({
      key: 'webhooks',
      name: t('rows.webhooks'),
      href: '/dashboard/webhook-deliveries',
      action: t('actions.open'),
      ...(webhooks === null
        ? { tone: 'warn' as const, state: unchecked, detail: t('detail.retry') }
        : {
            tone: webhooks.dead ? ('warn' as const) : webhooks.delivered ? ('ok' as const) : ('pending' as const),
            state: webhooks.dead ? t('state.failed', { count: webhooks.dead }) : webhooks.delivered ? t('state.healthy') : t('state.notSet'),
            detail: t('detail.delivered', { count: webhooks.delivered }),
          }),
    });
  }
  const lastImport = imports?.[0];
  lines.push({
    key: 'data',
    name: t('rows.data'),
    href: '/dashboard/account-health?tab=import',
    action: t('actions.open'),
    ...(imports === null
      ? { tone: 'warn' as const, state: unchecked, detail: t('detail.retry') }
      : lastImport
        ? {
            tone: lastImport.status === 'failed' ? ('bad' as const) : lastImport.error_count ? ('warn' as const) : ('ok' as const),
            state: t(`importStatus.${lastImport.status}`),
            detail: t('detail.lastImport', { created: lastImport.created_count, updated: lastImport.updated_count, errors: lastImport.error_count }),
          }
        : { tone: 'pending' as const, state: t('state.notSet'), detail: t('detail.noImports') }),
  });
  lines.push({
    key: 'security',
    name: t('rows.security'),
    href: getEntry('security')?.route ?? '/dashboard/settings',
    action: t('actions.open'),
    ...(secured === undefined
      ? { tone: 'warn' as const, state: unchecked, detail: t('detail.retry') }
      : {
          tone: secured ? ('ok' as const) : ('warn' as const),
          state: secured ? t('state.protected') : t('state.addProtection'),
          detail: t('detail.passkeys', { count: passkeys ?? 0 }),
        }),
  });
  if (isOwner && usage) {
    lines.push({
      key: 'billing',
      name: t('rows.billing'),
      href: getEntry('billing')?.route ?? '/dashboard/settings',
      action: t('actions.open'),
      tone: usage.level === 'ok' ? 'ok' : usage.level === 'warning' ? 'warn' : 'bad',
      state: usage.level === 'ok' ? t('state.healthy') : usage.level === 'warning' ? t('state.nearLimit') : t('state.atLimit'),
      detail: usage.unlimited ? t('detail.unlimited', { used: Math.round(usage.used) }) : t('detail.minutes', { used: Math.round(usage.used), total: usage.capacity }),
    });
  }

  const hasDead = !!webhooks?.dead;
  const usageAlert = isOwner && usage && usage.level !== 'ok' ? usage : null;
  const problems = (broken?.length ?? 0) + (hasDead ? 1 : 0) + (usageAlert ? 1 : 0) + recommendations.length;
  const incomplete = lines.some((l) => l.state === unchecked);

  return (
    <>
      <div>
        <h2 className="text-base font-semibold text-text-primary" aria-live="polite">
          {problems ? t('health.needs', { count: problems }) : incomplete ? t('health.partial') : t('health.good')}
        </h2>
      </div>

      {(!!broken?.length || hasDead || usageAlert || recommendations.length > 0) && (
        <Card padding="none" interactive={false}>
          <ul className="divide-y divide-border">
            {broken?.map((row) => {
              const h = getIntegrationHealth(row);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <StateMark tone="bad" label={`${t(`integration.${row.integration_type}`, { defaultValue: row.integration_type })}: ${t(`failure.${h.failure?.error_code ?? 'unknown'}`, { defaultValue: h.title })}`} />
                    <p className="mt-1 text-xs text-text-secondary">{t('health.reconnectHelp')}</p>
                  </div>
                  <ButtonLink size="sm" to="/dashboard/integrations">{t('actions.fix')}</ButtonLink>
                </li>
              );
            })}
            {hasDead && (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <StateMark tone="warn" label={t('state.failed', { count: webhooks.dead })} />
                  <p className="mt-1 text-xs text-text-secondary">{t('replay.help')}</p>
                </div>
                <Button variant="secondary" loading={replaying} onClick={() => setConfirming(true)}>
                  {t('replay.button')}
                </Button>
              </li>
            )}
            {usageAlert && (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <StateMark tone={usageAlert.level === 'limit' ? 'bad' : 'warn'} label={usageAlert.level === 'limit' ? t('state.atLimit') : t('state.nearLimit')} />
                  <p className="mt-1 text-xs text-text-secondary">{t('detail.minutes', { used: Math.round(usageAlert.used), total: usageAlert.capacity })}</p>
                </div>
                <ButtonLink size="sm" variant="secondary" to={getEntry('billing')?.route ?? '/dashboard/settings'}>{t('actions.open')}</ButtonLink>
              </li>
            )}
            {recommendations.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <StateMark tone={r.severity === 'important' ? 'warn' : 'pending'} label={t(`advice.${adviceKey(r.id)}.title`, { defaultValue: r.title })} />
                  <p className="mt-1 text-xs text-text-secondary">{t(`advice.${adviceKey(r.id)}.why`, { defaultValue: r.why })}</p>
                </div>
                <ButtonLink size="sm" to={getEntry(r.settingId)?.route ?? '/dashboard/settings'} variant="secondary">
                  {t('actions.open')}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card padding="none" interactive={false} className="overflow-x-auto">
        <table className="w-full text-start">
          <caption className="sr-only">{t('health.tableCaption')}</caption>
          <tbody className="divide-y divide-border">
            {lines.map((l) => (
              <tr key={l.key}>
                <th scope="row" className="px-4 py-3 text-start align-top">
                  <span className="block text-sm font-medium text-text-primary">{l.name}</span>
                  <span className="block text-xs font-normal text-text-secondary">{l.detail}</span>
                </th>
                <td className="px-4 py-3 align-middle"><StateMark tone={l.tone} label={l.state} /></td>
                <td className="px-4 py-3 text-end align-middle">
                  <Link to={l.href} aria-label={`${l.action}: ${l.name}`} className="focus-ring inline-flex min-h-touch whitespace-nowrap items-center rounded-control px-2 text-sm font-medium text-accent hover:underline">
                    {l.action}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={t('replay.confirmTitle')}
        description={t('replay.confirmBody')}
        confirmLabel={t('replay.button')}
        onConfirm={replay}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

/** `stale-key-<uuid>` shares one translation. */
const adviceKey = (id: string) => (id.startsWith('stale-key-') ? 'stale-key' : id);
