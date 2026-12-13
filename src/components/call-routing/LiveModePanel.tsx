import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { useCallRoutingT } from '@/i18n/callRoutingLiveNamespace';
import {
  RoutingConflictError,
  routingErrorKey,
  setRoutingLiveMode,
  type CallRoutingConfig,
  type LiveMode,
  type RoutingContext,
  type RoutingRecord,
} from '@/lib/callRouting';

const MODES: LiveMode[] = ['off', 'shadow', 'live'];

interface Props {
  accountOwnerId: string | undefined;
  userId: string | undefined;
  record: RoutingRecord | null;
  config: CallRoutingConfig;
  ctx: RoutingContext;
  onChanged: (record: RoutingRecord) => void;
  onConflict: () => void;
}

export function LiveModePanel({ accountOwnerId, userId, record, config, ctx, onChanged, onConflict }: Props) {
  const { t } = useCallRoutingT();
  const { toast } = useToast();
  const current: LiveMode = record?.liveMode ?? 'off';
  const [selected, setSelected] = useState<LiveMode>(current);
  const [saving, setSaving] = useState(false);
  const [confirmLive, setConfirmLive] = useState(false);

  useEffect(() => setSelected(current), [current]);

  const published = !!record?.published;
  const zoneMismatch = !!ctx.businessTimezone && ctx.businessTimezone !== config.timezone;
  const canApply = published && !!accountOwnerId && !!userId && !!record && selected !== current && !saving;

  const apply = async () => {
    if (!record || !userId || !accountOwnerId) return;
    setConfirmLive(false);
    setSaving(true);
    try {
      onChanged(await setRoutingLiveMode(accountOwnerId, userId, selected, record.updatedAt));
      toast(t('live.saved'), 'success');
    } catch (err) {
      if (err instanceof RoutingConflictError) {
        onConflict();
        toast(err.message, 'error');
      } else {
        const key = routingErrorKey(err);
        toast(key ? t(key) : t('live.saveFailed'), 'error');
        setSelected(current);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4 p-5 hover:translate-y-0">
      <div>
        <h2 className="text-sm font-semibold text-text-primary">{t('live.title')}</h2>
        <p className="text-xs text-text-secondary">{t('live.intro')}</p>
      </div>

      <fieldset className="space-y-2" disabled={!published || saving}>
        <legend className="mb-1 text-xs font-medium text-text-secondary">{t('live.mode.label')}</legend>
        {MODES.map((mode) => (
          <label
            key={mode}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${selected === mode ? 'border-accent bg-accent/5' : 'border-border'} ${!published ? 'opacity-60' : ''}`}
          >
            <input
              type="radio"
              name="call-routing-live-mode"
              className="focus-ring mt-0.5"
              value={mode}
              checked={selected === mode}
              onChange={() => setSelected(mode)}
            />
            <span>
              <span className="block text-sm font-medium text-text-primary">{t(`live.mode.${mode}.name`)}</span>
              <span className="block text-xs text-text-secondary">{t(`live.mode.${mode}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {!published && <p className="text-xs text-text-secondary">{t('live.needsPublish')}</p>}
      {zoneMismatch && (
        <p role="status" className="rounded-xl bg-warning-subtle p-3 text-xs text-warning">
          {t('live.timezoneMismatch', { flowZone: config.timezone, profileZone: ctx.businessTimezone ?? '' })}
        </p>
      )}
      <p className="text-xs text-text-secondary">{t('live.limits')}</p>

      <Button type="button" size="sm" disabled={!canApply} onClick={() => (selected === 'live' ? setConfirmLive(true) : void apply())}>
        {saving ? (
          <>
            <Loader2 size={14} className="animate-spin" /> {t('live.applying')}
          </>
        ) : (
          t('live.apply')
        )}
      </Button>

      <ConfirmDialog
        open={confirmLive}
        title={t('live.confirm.title')}
        description={t('live.confirm.body')}
        confirmLabel={t('live.confirm.action')}
        onConfirm={apply}
        onCancel={() => setConfirmLive(false)}
      />
    </Card>
  );
}
