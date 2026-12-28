import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { identityOf, type WaitingMessage } from '@/lib/liveOps';
import { fetchCustomerContext, type CustomerContext } from '@/lib/liveOpsApi';
import { formatCents } from '@/lib/quotes';
import { findLinkedCustomerId, formatMessageTime, type UnifiedConversation } from '@/lib/unifiedInbox';
import { ConversationThread } from './ConversationThread';
import { Chip, panelClass } from './shared';

const keyOf = (c: UnifiedConversation) => `${c.channel}:${c.id}`;
const PAGE = 50;

export function CustomerInbox({ conversations, messages, onChanged }: { conversations: UnifiedConversation[]; messages: WaitingMessage[]; onChanged: () => void }) {
  const { t } = useLiveOpsT();
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const waiting = useMemo(() => new Set(messages.map((m) => keyOf(m.conversation))), [messages]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((c) => !q || c.customerLabel.toLowerCase().includes(q) || c.customerContact.toLowerCase().includes(q))
      .sort((a, b) => Number(waiting.has(keyOf(b))) - Number(waiting.has(keyOf(a))) || Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  }, [conversations, query, waiting]);

  // Nothing is opened automatically: opening a thread marks it read.
  const selected = conversations.find((c) => keyOf(c) === selectedKey) ?? null;
  const person = selected && !selected.customerContact.includes('@') ? identityOf(selected.customerContact) : null;
  const sibling = person ? conversations.find((c) => keyOf(c) !== selectedKey && !c.customerContact.includes('@') && identityOf(c.customerContact) === person) : undefined;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
      <div className={`${selected ? 'hidden lg:block' : ''} min-w-0`}>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('inbox.search')} placeholder={t('inbox.search')} className="focus-ring w-full rounded-control border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary" />
        <p role="status" className="my-2 text-xs text-text-secondary">{list.length === 0 ? t('inbox.noResults') : t('inbox.results', { n: list.length })}</p>
        {list.length > 0 && (
          <ul className="max-h-96 lg:max-h-screen overflow-y-auto rounded-surface border border-border bg-bg-secondary">
            {list.slice(0, limit).map((c) => (
              <li key={keyOf(c)} className="border-b border-border last:border-b-0">
                <button type="button" aria-current={keyOf(c) === selectedKey} onClick={() => setSelectedKey(keyOf(c))} className={`focus-ring block w-full px-3 py-2.5 text-start ${keyOf(c) === selectedKey ? 'bg-cta/10' : 'hover:bg-bg-tertiary'}`}>
                  <span className="flex justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-text-primary">{c.customerLabel}</span>
                    <span className="shrink-0 text-xs tabular-nums text-text-secondary">{formatMessageTime(c.lastMessageAt)}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                    {t(`channel.${c.channel}`)}
                    {waiting.has(keyOf(c)) && <Chip tone="warning">{t('inbox.needsReply')}</Chip>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {list.length > limit && <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => setLimit((n) => n + PAGE)}>{t('showMore')}</Button>}
      </div>

      {selected ? (
        <>
          <section aria-label={t('thread.label')} className={panelClass}>
            <button type="button" onClick={() => setSelectedKey(null)} className="focus-ring mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-control text-sm text-text-secondary lg:hidden">
              <ArrowLeft size={15} aria-hidden="true" className="rtl:-scale-x-100" />
              {t('inbox.back')}
            </button>
            <h2 className="truncate text-lg font-semibold text-text-primary">{selected.customerLabel}</h2>
            <p className="mb-3 text-xs text-text-secondary">
              {t(`channel.${selected.channel}`)} <bdi dir="ltr" className="ms-2">{selected.customerContact}</bdi>
            </p>
            {sibling && (
              <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-inset border border-warning/30 bg-warning-subtle px-3 py-2 text-sm text-warning">
                <span>{t('inbox.sameNumber', { channel: t(`channel.${sibling.channel}`) })}</span>
                <Button type="button" size="xs" variant="secondary" onClick={() => setSelectedKey(keyOf(sibling))}>{t('inbox.open')}</Button>
              </div>
            )}
            <ConversationThread key={keyOf(selected)} conversation={selected} onSent={onChanged} />
          </section>
          <ContextPanel key={`ctx-${keyOf(selected)}`} contact={selected.customerContact} />
        </>
      ) : (
        <p className={`${panelClass} hidden text-sm text-text-secondary lg:col-span-2 lg:block`}>{t('pick')}</p>
      )}
    </div>
  );
}

function ContextPanel({ contact }: { contact: string }) {
  const { t } = useLiveOpsT();
  const { isOwner, permissions } = useAuth();
  const canBilling = isOwner || !!permissions.can_view_billing;
  const [data, setData] = useState<CustomerContext | null | 'loading' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await findLinkedCustomerId(contact);
        const context = id ? await fetchCustomerContext(id, canBilling) : null;
        if (!cancelled) setData(context);
      } catch {
        if (!cancelled) setData('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contact, canBilling]);

  return (
    <aside aria-label={t('ctx.title')} aria-busy={data === 'loading'} className={panelClass}>
      <h3 className="text-sm font-semibold text-text-primary">{t('ctx.title')}</h3>
      {data === 'loading' && <div className="mt-3 h-20 animate-pulse rounded-inset bg-bg-tertiary motion-reduce:animate-none" />}
      {data === 'error' && <p role="alert" className="mt-2 text-sm text-danger">{t('ctx.error')}</p>}
      {data === null && <p className="mt-2 text-sm text-text-secondary">{t('ctx.unknown')}</p>}
      {data && typeof data === 'object' && (
        <>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-text-secondary">{t('ctx.openJobs')}</dt>
              <dd className="text-text-primary">
                {data.jobs.length === 0 ? t('ctx.noJobs') : data.jobs.slice(0, 3).map((j) => (
                  <span key={j.id} className="block">
                    {j.service_type || j.job_status}
                    {j.scheduled_datetime && <span className="ms-2 text-text-secondary">{new Date(j.scheduled_datetime).toLocaleDateString()}</span>}
                  </span>
                ))}
              </dd>
            </div>
            {data.openInvoiceCents !== null && (
              <div>
                <dt className="text-text-secondary">{t('ctx.invoices')}</dt>
                <dd className="tabular-nums text-text-primary">{formatCents(data.openInvoiceCents)}</dd>
              </div>
            )}
            {data.address && (
              <div>
                <dt className="text-text-secondary">{t('ctx.address')}</dt>
                <dd dir="auto" className="text-text-primary">{data.address}</dd>
              </div>
            )}
            <div>
              <dt className="text-text-secondary">{t('ctx.pastJobs')}</dt>
              <dd className="tabular-nums text-text-primary">{data.pastJobs}</dd>
            </div>
            <div>
              <dt className="text-text-secondary">{t('ctx.stage')}</dt>
              <dd className="text-text-primary">{data.stage}</dd>
            </div>
          </dl>
          <Link to={`/dashboard/customers/${data.id}`} className="focus-ring mt-3 inline-block rounded text-sm font-medium text-accent underline">
            {t('ctx.profile')}
          </Link>
        </>
      )}
    </aside>
  );
}
