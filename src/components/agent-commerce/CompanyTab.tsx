import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { formatCurrency } from '@/lib/format';
import { upsertAgentSpendingLimit } from '@/lib/agentGovernance';
import { spendRows } from '@/lib/agentCommerce';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Chip, DataRows, Heading, Note, Panel, type TabProps } from './shared';

export function CompanyTab({ data, isOwner, lang, act, busy }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const rows = spendRows(data.monthLog, data.limits, data.catalog);
  const [slug, setSlug] = useState('');
  const [amount, setAmount] = useState('');
  const money = (cents: number) => formatCurrency(cents / 100, 'USD', undefined, lang);
  const cents = Math.round(Number(amount) * 100);
  const valid = Number.isSafeInteger(cents) && cents > 0 && cents <= 2_000_000_000;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (valid && (await act(() => upsertAgentSpendingLimit({ actionSlug: slug || null, period: 'monthly', limitCents: cents }), 'toast.cap'))) setAmount('');
  };

  return (
    <div className="space-y-4">
      <div><Heading>{t('company.title')}</Heading><Note>{t('company.sub')}</Note></div>
      <Panel>
        <DataRows label={t('company.title')} head={[t('col.action'), t('col.spent'), t('col.cap'), t('col.status')]}>
          {rows.map((r) => {
            const over = r.capCents !== null && r.spentCents > r.capCents;
            const pct = r.capCents ? Math.min(100, (r.spentCents / r.capCents) * 100) : 0;
            const label = r.label ?? t('company.all');
            return (
              <tr key={r.slug ?? 'all'}>
                <td>{label}</td>
                <td>{money(r.spentCents)}</td>
                <td className="w-2/5">
                  {r.capCents === null ? t('company.noCap') : (
                    <>
                      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="h-2 overflow-hidden rounded bg-bg-tertiary">
                        <div className={`h-full ${over ? 'bg-warning' : 'bg-cta'}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-xs text-text-secondary">{money(r.capCents)}</span>
                    </>
                  )}
                </td>
                <td>{r.capCents === null ? '—' : <Chip tone={over ? 'warning' : 'success'}>{t(over ? 'company.over' : 'company.within')}</Chip>}</td>
              </tr>
            );
          })}
        </DataRows>
      </Panel>
      {isOwner ? (
        <Panel>
          <form onSubmit={(e) => void submit(e)} className="grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]">
            <Select label={t('col.action')} value={slug} onChange={(e) => setSlug(e.target.value)}>
              <option value="">{t('company.all')}</option>
              {data.catalog.filter((c) => c.has_cost).map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
            </Select>
            <Input label={t('company.amount')} type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Button type="submit" disabled={!valid || busy}>{t('company.setCap')}</Button>
          </form>
        </Panel>
      ) : <Note>{t('ownerOnly')}</Note>}
    </div>
  );
}
