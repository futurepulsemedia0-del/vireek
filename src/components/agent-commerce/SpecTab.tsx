import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/lib/format';
import { liveChecks } from '@/lib/agentCommerce';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Chip, DataRows, Heading, Note, Panel, type TabProps } from './shared';

// Engineering reference, kept in English like code identifiers.
const DECISIONS = [
  ['External writes ask first', 'Allow all, or approval', 'Approval by default', 'Slower first action'],
  ['Phone identity is a claim', 'Trust, or label unverified', 'Unverified with a confidence band', 'Friction for honest agents'],
  ['Agent content is data', 'Render, or summarize', 'Only counts and ids are shown', 'No rich preview'],
  ['No estimated money', 'Invent a cost, or omit', 'Show only recorded amounts', 'Fewer headline numbers'],
  ['One page over existing tables', 'New schema, or reuse', 'Reuse plus one read-only RPC', 'Bound by existing models'],
];
const RISKS = [
  ['Agent spam or fraud', 'Rate limit, daily quota, denial log', 'Blocked requests rise'],
  ['Wrong promise to an agent', 'Approval queue and holds', 'Rejected after approval'],
  ['Spend runs away', 'Monthly caps enforced server-side', 'Any row over cap'],
  ['Leaked agent key', 'One-time display, hashed storage, revoke', 'Probe denials on a known key'],
  ['Cross-tenant exposure', 'RLS and owner-scoped functions', 'Database authorization tests'],
];
const CONTRACTS = [
  ['list_agent_network_clients / _calls', 'owner, admin, can_manage_security'],
  ['list_agent_commerce_denials', 'owner, admin, can_manage_security'],
  ['create / revoke_agent_network_client', 'owner, admin, can_manage_security'],
  ['upsert_agent_permission / _spending_limit', 'owner'],
  ['decide_agent_action', 'owner'],
  ['agent_hold_decide', 'enforced by the database function'],
  ['update_agent_caller_settings', 'owner'],
];

export function SpecTab({ data, lang }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const checks = liveChecks(data.clients, data.netCalls, data.holds);
  const table = (title: string, head: string[], rows: string[][]) => (
    <>
      <Heading>{title}</Heading>
      <Panel><DataRows label={title} head={head}>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} dir="ltr">{c}</td>)}</tr>)}</DataRows></Panel>
    </>
  );
  return (
    <div className="space-y-4">
      <Heading>{t('spec.checks')}</Heading>
      <Note>{t(data.failed ? 'partial' : 'spec.scope')}</Note>
      <Panel>
        <DataRows label={t('spec.checks')} head={[t('spec.check'), t('col.status'), t('spec.violations')]}>
          {checks.map((c) => (
            <tr key={c.id}>
              <td>{t(`spec.${c.id}`)}</td>
              <td><Chip tone={data.failed ? 'neutral' : c.pass ? 'success' : 'danger'}>{t(data.failed ? 'spec.unknown' : c.pass ? 'spec.pass' : 'spec.fail')}</Chip></td>
              <td>{formatNumber(c.evidence, undefined, lang)}</td>
            </tr>
          ))}
        </DataRows>
      </Panel>
      {table('Decisions', ['Decision', 'Options', 'Choice', 'Trade-off'], DECISIONS)}
      {table('Premortem', ['Failure', 'Prevention', 'Early signal'], RISKS)}
      {table('Backend contracts', ['Function', 'Permission'], CONTRACTS)}
    </div>
  );
}
