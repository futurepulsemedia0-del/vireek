import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { FRAMEWORKS } from '@/lib/complianceStatus';
import { SUBPROCESSOR_CATEGORIES, SUBPROCESSORS_LAST_UPDATED } from '@/lib/subprocessors';
import { fetchRegions, fetchResidency } from '@/lib/trustPack/api';
import { useToast } from '@/contexts/ToastContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Btn, Card, Chip, Loadable, Table, useLoad } from './ui';

type Filter = 'all' | 'required' | 'optional';

export function TrustTab({ ownerId }: { ownerId: string }) {
  const t = useDataGovernanceT();
  const { toast } = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const load = useCallback(async () => {
    const [regions, residency] = await Promise.all([fetchRegions(), fetchResidency(ownerId)]);
    return { regions, residency };
  }, [ownerId]);
  const state = useLoad(load);
  const rows = SUBPROCESSOR_CATEGORIES.filter((c) => filter === 'all' || c.required === (filter === 'required')).flatMap((c) => c.processors);

  // The procurement summary stays in English: it quotes the public legal statements verbatim.
  const copy = async () => {
    const text = [
      '# Vireek procurement summary',
      '## Certifications',
      ...FRAMEWORKS.map((f) => `- ${f.name}: ${f.statusLabel}. ${f.statement}`),
      `## Subprocessors (updated ${SUBPROCESSORS_LAST_UPDATED})`,
      ...SUBPROCESSOR_CATEGORIES.flatMap((c) => c.processors.map((p) => `- ${p.name} | ${p.purpose} | ${p.location}${c.required ? '' : ' | only if you connect it'}`)),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast(t('trust.copied'), 'success');
    } catch {
      toast(t('trust.copyFailed'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card title={t('trust.frameworks')} action={<Btn variant="primary" onClick={() => void copy()}>{t('trust.export')}</Btn>}>
        <Table caption={t('trust.frameworks')} head={[t('trust.framework'), t('common.status')]}>
          {FRAMEWORKS.map((f) => (
            <tr key={f.id}>
              <td dir="ltr">{f.name}<p className="text-xs text-text-secondary">{f.statement}</p></td>
              <td><Chip tone={f.status === 'held' ? 'ok' : 'neutral'}>{t(f.status === 'held' ? 'trust.held' : 'trust.notHeld')}</Chip></td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card
        title={t('trust.processors')}
        action={
          <div className="flex gap-2">
            {(['all', 'required', 'optional'] as const).map((f) => (
              <Btn key={f} aria-pressed={filter === f} variant={filter === f ? 'primary' : 'secondary'} onClick={() => setFilter(f)}>{t(`trust.filter.${f}`)}</Btn>
            ))}
          </div>
        }
      >
        <Table caption={t('trust.processors')} head={[t('trust.vendor'), t('trust.purpose'), t('trust.location')]}>
          {rows.map((p) => (
            <tr key={`${p.name}-${p.purpose}`} dir="auto">
              <td><bdi>{p.name}</bdi></td>
              <td><bdi>{p.purpose}</bdi></td>
              <td><bdi>{p.location}</bdi></td>
            </tr>
          ))}
        </Table>
      </Card>
      <Loadable state={state}>
        {({ regions, residency }) => (
          <Card title={t('trust.regions')}>
            <Table caption={t('trust.regions')} head={[t('overview.region'), t('common.status')]}>
              {regions.map((r) => (
                <tr key={r.code}>
                  <td><bdi>{r.label}</bdi> {residency?.region === r.code && <Chip tone="ok">{t('trust.selected')}</Chip>}</td>
                  <td><Chip tone={r.is_available ? 'ok' : 'neutral'}>{t(r.is_available ? 'trust.available' : 'trust.planned')}</Chip></td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
      </Loadable>
      <div className="flex flex-wrap gap-4 text-sm font-medium">
        <Link className="focus-ring text-accent underline" to="/dashboard/trust-pack">{t('trust.pack')}</Link>
        <Link className="focus-ring text-accent underline" to="/trust">{t('trust.public')}</Link>
      </div>
    </div>
  );
}
