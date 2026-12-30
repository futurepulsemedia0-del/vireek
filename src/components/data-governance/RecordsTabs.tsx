import { useCallback, useState, type FormEvent } from 'react';
import { fetchConsentRecords, fetchPiiRegistry, recordConsent, type ConsentType } from '@/lib/dataGovernance';
import { formatDate } from '@/lib/format';
import { useToast } from '@/contexts/ToastContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Btn, Card, Chip, Loadable, Table, inputClass, useLoad } from './ui';

const TYPES: ConsentType[] = ['marketing_sms', 'marketing_email', 'call_recording', 'data_processing'];

export function ConsentTab({ ownerId }: { ownerId: string }) {
  const t = useDataGovernanceT();
  const { toast } = useToast();
  const load = useCallback(() => fetchConsentRecords(100), []);
  const state = useLoad(load);
  const [type, setType] = useState<ConsentType>('marketing_sms');
  const [contact, setContact] = useState('');
  const [granted, setGranted] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = contact.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const email = value.includes('@');
      await recordConsent({ userId: ownerId, consentType: type, granted, contactEmail: email ? value : undefined, contactPhone: email ? undefined : value, source: 'manual' });
      toast(t('consent.saved'), 'success');
      setContact('');
      void state.reload();
    } catch {
      toast(t('consent.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <p className="mb-3 text-sm text-text-secondary">{t('consent.intro')}</p>
        <form onSubmit={submit} className="grid gap-2 sm:grid-cols-4">
          <select aria-label={t('consent.type')} value={type} onChange={(e) => setType(e.target.value as ConsentType)} className={inputClass}>
            {TYPES.map((v) => <option key={v} value={v}>{t(`consent.types.${v}`)}</option>)}
          </select>
          <input required dir="ltr" aria-label={t('consent.contact')} placeholder={t('consent.contact')} value={contact} onChange={(e) => setContact(e.target.value)} className={inputClass} />
          <select aria-label={t('consent.decision')} value={granted ? '1' : '0'} onChange={(e) => setGranted(e.target.value === '1')} className={inputClass}>
            <option value="1">{t('consent.granted')}</option>
            <option value="0">{t('consent.revoked')}</option>
          </select>
          <Btn type="submit" variant="primary" disabled={busy}>{t('consent.record')}</Btn>
        </form>
      </Card>
      <Loadable state={state}>
        {(list) => (
          <Card>
            {list.length === 0 ? (
              <p className="text-sm text-text-secondary">{t('consent.empty')}</p>
            ) : (
              <Table caption={t('tabs.consent')} head={[t('consent.contact'), t('consent.type'), t('consent.date'), t('consent.decision')]}>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td><bdi>{c.contact_phone || c.contact_email || '—'}</bdi></td>
                    <td>{t(`consent.types.${c.consent_type}`)}</td>
                    <td>{formatDate(c.created_at)}</td>
                    <td><Chip tone={c.granted ? 'ok' : 'danger'}>{t(c.granted ? 'consent.granted' : 'consent.revoked')}</Chip></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        )}
      </Loadable>
    </div>
  );
}

export function PiiTab() {
  const t = useDataGovernanceT();
  const state = useLoad(fetchPiiRegistry);
  return (
    <Loadable state={state}>
      {(list) => (
        <Card>
          <p className="mb-3 text-sm text-text-secondary">{t('pii.intro')}</p>
          {list.length === 0 ? (
            <p className="text-sm text-text-secondary">{t('pii.empty')}</p>
          ) : (
            <Table caption={t('tabs.pii')} head={[t('pii.table'), t('pii.column'), t('pii.class'), t('pii.sensitivity'), t('pii.masking')]}>
              {list.map((p) => (
                <tr key={p.id} dir="ltr">
                  <td className="font-mono text-xs">{p.table_name}</td>
                  <td className="font-mono text-xs">{p.column_name}</td>
                  <td>{p.classification.replace(/_/g, ' ')}</td>
                  <td><Chip tone={p.sensitivity === 'critical' ? 'danger' : p.sensitivity === 'high' ? 'warn' : 'neutral'}>{p.sensitivity}</Chip></td>
                  <td>{p.masking_strategy.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </Loadable>
  );
}
