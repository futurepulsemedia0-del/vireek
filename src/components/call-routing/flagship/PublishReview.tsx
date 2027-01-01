import { Rocket } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { describeTarget, type CallRoutingConfig, type RoutingContext } from '@/lib/callRouting';
import { diffConfigs } from './model';

interface Props {
  config: CallRoutingConfig;
  published: CallRoutingConfig | null;
  ctx: RoutingContext;
  publishedVersion: number;
  errorCount: number;
  busy: boolean;
  onPublish: () => void;
}

export function PublishReview({ config, published, ctx, publishedVersion, errorCount, busy, onPublish }: Props) {
  const { t } = usePhoneFlagshipT();
  const changes = diffConfigs(published, config);
  return (
    <div className="mt-3">
      <p role="status" className={`inline-block rounded-control px-2 py-1 text-xs font-medium ${errorCount ? 'bg-danger/10 text-danger' : 'bg-success-subtle text-success'}`}>
        {errorCount ? t('publish.blocked', { number: errorCount }) : t('publish.passed')}
      </p>
      <h3 className="mt-3 text-sm font-semibold text-text-primary">{t('publish.changes')}</h3>
      {changes.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('publish.none')}</p>
      ) : (
        <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-text-primary">
          {changes.map((c, i) => (
            <li key={i}>{t(`change.${c.kind}`, { name: c.name, from: c.from, to: c.to, target: c.target ? describeTarget(c.target, config, ctx) : '' })}</li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex justify-end">
        <Button type="button" size="sm" onClick={onPublish} disabled={busy || errorCount > 0 || changes.length === 0}>
          <Rocket className="icon-sm" /> {t('publish.button', { version: publishedVersion + 1 })}
        </Button>
      </div>
    </div>
  );
}
