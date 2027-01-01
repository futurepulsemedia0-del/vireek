import { Link } from 'react-router-dom';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { fetchRegistration } from '@/lib/smsCompliance';
import { supabase } from '@/lib/supabase';
import { Chip, Panel, type Tone } from './Panel';
import { useLoad } from './useLoad';

interface Row {
  key: 'dnc' | 'registry' | 'a2p' | 'disclosure';
  tone: Tone;
  status: string;
  values: Record<string, string | number>;
  to: string;
}

const DAY_MS = 86_400_000;
type Outcome = Omit<Row, 'key' | 'to'>;

/** One failed read marks only its own row. A read that failed is never shown as "none". */
async function row(key: Row['key'], to: string, read: () => Promise<Outcome>): Promise<Row> {
  try {
    return { key, to, ...(await read()) };
  } catch {
    return { key, to, tone: 'none', status: 'unreadable', values: {} };
  }
}

export async function loadComplianceRows(ownerId: string, now: Date = new Date()): Promise<Row[]> {
  const head = { count: 'exact' as const, head: true };
  const count = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count: n, error } = await query;
    if (error || n === null) throw new Error('count failed');
    return n;
  };
  const since = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const disclosures = () => supabase.from('call_ai_disclosures').select('id', head).eq('user_id', ownerId).gte('created_at', since);

  return Promise.all([
    row('dnc', '/dashboard/settings/sms-compliance', async () => {
      const n = await count(supabase.from('dnc_suppressions').select('id', head).eq('user_id', ownerId));
      return { tone: 'none', status: 'recorded', values: { number: n } };
    }),
    row('registry', '/dashboard/settings/sms-compliance', async (): Promise<Outcome> => {
      const { data, error } = await supabase.from('dnc_registry_lists').select('expires_at').eq('account_owner_id', ownerId).eq('status', 'active');
      if (error) throw error;
      const lists = (data ?? []) as { expires_at: string | null }[];
      const expired = lists.filter((l) => l.expires_at && new Date(l.expires_at) <= now).length;
      if (lists.length === 0) return { tone: 'warn', status: 'missing', values: {} };
      return { tone: expired ? 'bad' : 'ok', status: expired ? 'expired' : 'active', values: { number: expired || lists.length } };
    }),
    row('a2p', '/dashboard/settings/sms-compliance', async () => {
      const r = await fetchRegistration(ownerId);
      const statuses = [String(r.a2p_brand_status), String(r.a2p_campaign_status)];
      const approved = statuses.every((s) => s === 'approved');
      const failed = statuses.some((s) => s === 'rejected' || s === 'failed');
      return {
        tone: approved ? 'ok' : failed ? 'bad' : 'warn',
        status: approved ? 'approved' : failed ? 'rejected' : 'incomplete',
        values: { reason: failed ? r.a2p_rejection_reason ?? '' : '' },
      };
    }),
    row('disclosure', '/dashboard/calls', async (): Promise<Outcome> => {
      const [total, gaps] = await Promise.all([count(disclosures()), count(disclosures().in('status', ['late', 'partial', 'missing']))]);
      if (total === 0) return { tone: 'none', status: 'noCalls', values: {} };
      return { tone: gaps ? 'warn' : 'ok', status: gaps ? 'gaps' : 'checked', values: { number: gaps, total } };
    }),
  ]);
}

export function ComplianceOverview({ ownerId }: { ownerId: string }) {
  const { t } = usePhoneFlagshipT();
  const [state, retry] = useLoad(ownerId, () => loadComplianceRows(ownerId));
  return (
    <Panel title={t('compliance.title')} state={state} onRetry={retry}>
      {(rows) => (
        <>
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Link to={r.to} className="focus-ring w-44 font-medium text-text-primary hover:underline">{t(`compliance.${r.key}`)}</Link>
                <Chip tone={r.tone}>{t(`complianceStatus.${r.status}`, r.values)}</Chip>
                {r.values.reason ? <span className="text-xs text-text-secondary">{r.values.reason}</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-secondary">{t('compliance.legal')}</p>
        </>
      )}
    </Panel>
  );
}
