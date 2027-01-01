import { ChevronRight, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import {
  describeTarget,
  wallClockNow,
  type CallRoutingConfig,
  type RoutingContext,
  type SimulationInput,
  type SimulationResult,
} from '@/lib/callRouting';
import { SarahOrb, type OrbState } from './SarahOrb';
import { FIELD_CLASS, PANEL_CLASS } from './shared';

interface Props {
  config: CallRoutingConfig;
  ctx: RoutingContext;
  input: SimulationInput;
  result: SimulationResult;
  published: CallRoutingConfig | null;
  publishedResult: SimulationResult | null;
  publishedVersion: number;
  languageOptions: string[];
  onChange: (input: SimulationInput) => void;
}

export function CallTestCard({ config, ctx, input, result, published, publishedResult, publishedVersion, languageOptions, onChange }: Props) {
  const { t } = usePhoneFlagshipT();
  const set = (patch: Partial<SimulationInput>) => onChange({ ...input, ...patch });
  const matched = config.rules.find((r) => r.id === result.matchedRuleId);
  const orb: OrbState = input.emergency ? 'emergency' : result.finalKind === 'ai' ? 'speaking' : result.finalKind === 'voicemail' ? 'idle' : 'handoff';
  // Compare where the call is routed first, not who happens to answer in this scenario.
  const firstTarget = (cfg: CallRoutingConfig, r: SimulationResult) =>
    describeTarget(cfg.rules.find((x) => x.id === r.matchedRuleId)?.target ?? cfg.fallback, cfg, ctx);
  const destination = firstTarget(config, result);
  const publishedTarget = published && publishedResult ? firstTarget(published, publishedResult) : '';
  const differs = publishedVersion > 0 && publishedTarget && publishedTarget !== destination;
  const checked = result.trace.filter((s) => s.status === 'matched' || s.status === 'not_matched');

  return (
    <section aria-labelledby="call-test-title" className={`${PANEL_CLASS} mb-4`}>
      <h2 id="call-test-title" className="font-display text-lg text-text-primary">{t('test.title')}</h2>
      <p className="text-xs text-text-secondary">{t('test.note')}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="text-xs font-medium text-text-secondary">
          {t('test.date')}
          <input type="date" className={FIELD_CLASS} value={input.at.date} onChange={(e) => e.target.value && set({ at: { ...input.at, date: e.target.value } })} />
        </label>
        <label className="text-xs font-medium text-text-secondary">
          {t('test.time')}
          <input type="time" className={FIELD_CLASS} value={input.at.time} onChange={(e) => e.target.value && set({ at: { ...input.at, time: e.target.value } })} />
        </label>
        <label className="text-xs font-medium text-text-secondary">
          {t('test.language')}
          <select className={FIELD_CLASS} value={input.language} onChange={(e) => set({ language: e.target.value })}>
            <option value="">{t('test.notDetected')}</option>
            {languageOptions.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-text-secondary">
          {t('test.department')}
          <select className={FIELD_CLASS} value={input.departmentId ?? ''} onChange={(e) => set({ departmentId: e.target.value || null })}>
            <option value="">{t('test.none')}</option>
            {config.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-text-secondary">
          {t('test.ring')}
          <select className={FIELD_CLASS} value={input.ringOutcome} onChange={(e) => set({ ringOutcome: e.target.value as SimulationInput['ringOutcome'] })}>
            <option value="answered">{t('test.answered')}</option>
            <option value="no_answer">{t('test.noAnswer')}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 self-end py-2 text-sm text-text-primary">
          <input type="checkbox" className="focus-ring h-4 w-4 rounded border-border" checked={input.emergency} onChange={(e) => set({ emergency: e.target.checked })} />
          {t('test.urgent')}
        </label>
      </div>
      <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => set({ at: wallClockNow(config.timezone) })}>
        <Clock className="icon-sm" /> {t('test.now', { timezone: config.timezone })}
      </Button>

      <div role="status" aria-live="polite" className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <SarahOrb state={orb} label={t(`orb.${orb}`)} />
        <span className="text-sm text-text-secondary">{t('test.goesTo')}</span>
        <span className="font-display text-xl text-text-primary">{destination}</span>
        <span className="text-xs text-text-secondary">{t('test.answeredBy', { name: result.finalLabel })}</span>
      </div>

      <ol aria-label={t('test.path')} className="mt-2 flex flex-wrap items-center gap-1 text-xs text-text-secondary">
        <li className="rounded-control bg-bg-tertiary px-2 py-0.5">{t('flow.callIn')}</li>
        {checked.map((s) => (
          <li key={s.ruleId} className="flex items-center gap-1">
            <ChevronRight aria-hidden="true" className="icon-micro rtl:rotate-180" />
            <span className={`rounded-control px-2 py-0.5 ${s.ruleId === matched?.id ? 'bg-accent/10 font-semibold text-text-primary' : 'bg-bg-tertiary'}`}>
              {s.name}: {t(s.status === 'matched' ? 'test.yes' : 'test.no')}
            </span>
          </li>
        ))}
      </ol>

      {differs && (
        <p className="mt-3 rounded-control bg-warning-subtle px-3 py-2 text-sm text-text-primary">
          {t('test.differs', { version: publishedVersion, name: publishedTarget })}
        </p>
      )}

      <details className="mt-3">
        <summary className="focus-ring cursor-pointer text-xs font-medium text-text-secondary">{t('test.why')}</summary>
        <ol className="mt-2 space-y-1 text-xs text-text-primary">
          {result.attempts.map((a, i) => (
            <li key={`a${i}`}>{a.label} · {t(`outcome.${a.outcome}`)}{a.note ? ` · ${a.note}` : ''}</li>
          ))}
          {result.trace.map((s) => <li key={s.ruleId} className="text-text-secondary">{s.name}: {s.detail}</li>)}
        </ol>
      </details>
    </section>
  );
}
