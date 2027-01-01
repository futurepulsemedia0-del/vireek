import { ChevronDown, ChevronUp } from 'lucide-react';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import {
  describeCondition,
  describeTarget,
  type CallRoutingConfig,
  type RoutingContext,
  type RoutingIssue,
  type RoutingTarget,
} from '@/lib/callRouting';
import { destinationOptions, targetFromKey, targetKey } from './model';
import { FIELD_CLASS } from './shared';

interface Props {
  config: CallRoutingConfig;
  ctx: RoutingContext;
  selectedId: string | null;
  matchedRuleId: string | null;
  issues: RoutingIssue[];
  onSelect: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onToggle: (id: string) => void;
  onTarget: (id: string, target: RoutingTarget) => void;
}

const MOVE_CLASS = 'focus-ring rounded-control border border-border p-2 text-text-secondary hover:bg-bg-tertiary disabled:opacity-30';
// Below `md` each row becomes a stacked block; no horizontal scrolling on phones.
const ROW_CLASS = 'block border-b border-border py-2 md:table-row md:py-0';
const CELL_CLASS = 'block px-3 py-1.5 align-top md:table-cell md:py-3';

export function RulesTable({ config, ctx, selectedId, matchedRuleId, issues, onSelect, onMove, onToggle, onTarget }: Props) {
  const { t } = usePhoneFlagshipT();

  const destinationSelect = (id: string, target: RoutingTarget, label: string) => (
    <select className={FIELD_CLASS} aria-label={label} value={targetKey(target)} onChange={(e) => onTarget(id, targetFromKey(e.target.value, target))}>
      {destinationOptions(target, config, ctx).map((key) => (
        <option key={key} value={key}>{describeTarget(targetFromKey(key, target), config, ctx)}</option>
      ))}
    </select>
  );

  const nameButton = (id: string, name: string, detail: string, badge?: string, error?: string) => (
    <button type="button" onClick={() => onSelect(id)} aria-current={selectedId === id ? 'true' : undefined} className="focus-ring w-full rounded-control text-start">
      <span className="block text-sm font-semibold text-text-primary">
        {name}
        {badge && <span className="ms-2 rounded-control bg-accent/10 px-2 py-0.5 text-xs">{badge}</span>}
      </span>
      <span className="block text-xs text-text-secondary">{detail}</span>
      {error && <span className="block text-xs text-danger">{error}</span>}
    </button>
  );

  return (
    <table className="block w-full md:table" aria-label={t('flow.tableLabel')}>
      <thead className="hidden text-xs text-text-secondary md:table-header-group">
        <tr className="border-b border-border">
          <th scope="col" className="px-3 py-2 text-start font-medium">{t('flow.priority')}</th>
          <th scope="col" className="px-3 py-2 text-start font-medium">{t('flow.if')}</th>
          <th scope="col" className="px-3 py-2 text-start font-medium">{t('flow.then')}</th>
          <th scope="col" className="px-3 py-2 text-start font-medium">{t('flow.move')}</th>
        </tr>
      </thead>
      <tbody className="block md:table-row-group">
        {config.rules.map((rule, i) => {
          const name = rule.name || t('flow.untitled');
          const matched = rule.id === matchedRuleId;
          return (
            <tr key={rule.id} className={`${ROW_CLASS} ${matched ? 'bg-accent/10' : ''} ${rule.enabled ? '' : 'opacity-60'}`}>
              <td className={`${CELL_CLASS} text-sm tabular-nums text-text-secondary`}>{i + 1}</td>
              <td className={CELL_CLASS}>
                {nameButton(rule.id, name, describeCondition(rule, config), matched ? t('flow.matched') : !rule.enabled ? t('flow.off') : undefined, issues.find((x) => x.ruleId === rule.id && x.severity === 'error')?.message)}
              </td>
              <td className={CELL_CLASS}>
                {destinationSelect(rule.id, rule.target, `${t('flow.then')} ${name}`)}
                {rule.overflow && <span className="mt-1 block text-xs text-text-secondary">{t('flow.overflow', { name: describeTarget(rule.overflow, config, ctx) })}</span>}
              </td>
              <td className={CELL_CLASS}>
                <div className="flex items-center gap-2">
                  <button type="button" className={MOVE_CLASS} disabled={i === 0} onClick={() => onMove(rule.id, -1)} aria-label={t('flow.up', { name })}><ChevronUp className="icon-sm" /></button>
                  <button type="button" className={MOVE_CLASS} disabled={i === config.rules.length - 1} onClick={() => onMove(rule.id, 1)} aria-label={t('flow.down', { name })}><ChevronDown className="icon-sm" /></button>
                  <input type="checkbox" role="switch" className="focus-ring h-4 w-4 rounded border-border" checked={rule.enabled} onChange={() => onToggle(rule.id)} aria-label={t('flow.enable', { name })} />
                </div>
              </td>
            </tr>
          );
        })}
        <tr className={ROW_CLASS}>
          <td className={`${CELL_CLASS} text-sm tabular-nums text-text-secondary`}>{config.rules.length + 1}</td>
          <td className={CELL_CLASS}>{nameButton('fallback', t('flow.everything'), t('flow.everythingDetail'), matchedRuleId === null ? t('flow.matched') : undefined)}</td>
          <td className={CELL_CLASS}>{destinationSelect('fallback', config.fallback, `${t('flow.then')} ${t('flow.everything')}`)}</td>
          <td className={CELL_CLASS} />
        </tr>
      </tbody>
    </table>
  );
}
