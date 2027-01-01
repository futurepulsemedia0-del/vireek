import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { SarahOrb } from './SarahOrb';
import { PANEL_CLASS } from './shared';

export interface EscalationStep {
  id: string;
  name: string | null;
  minutes: number;
  via: 'sms' | 'call' | 'both';
}

export function OnCallTonight({ name, steps }: { name: string | null; steps: EscalationStep[] }) {
  const { t } = usePhoneFlagshipT();
  return (
    <section aria-label={t('oncall.title')} className={`${PANEL_CLASS} mb-6`}>
      <div className="flex items-center gap-3">
        <SarahOrb state={name ? 'handoff' : 'idle'} label={t(name ? 'orb.handoff' : 'orb.idle')} />
        <div className="min-w-0">
          <p className="text-xs text-text-secondary">{t('oncall.title')}</p>
          <p className="font-display text-xl text-text-primary">{name ?? t('oncall.nobody')}</p>
        </div>
      </div>
      <h2 className="mt-3 text-sm font-semibold text-text-primary">{t('oncall.escalation')}</h2>
      {steps.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('oncall.noSteps')}</p>
      ) : (
        <ol className="mt-1 flex flex-wrap gap-2 text-xs text-text-primary">
          {steps.map((s) => (
            <li key={s.id} className="rounded-chip bg-bg-tertiary px-2 py-1">
              {t('oncall.step', { name: s.name ?? t('oncall.unassigned'), minutes: s.minutes, via: t(`via.${s.via}`) })}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
