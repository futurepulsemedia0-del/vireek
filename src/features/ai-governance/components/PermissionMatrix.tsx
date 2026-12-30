import { useTranslation } from 'react-i18next';
import type { ActionPolicy, AuditEntry } from '../types';
import { LEVELS } from '../types';
import { clampLevel, whatIf } from '../model';
import { card, cx, field, useFormat } from '../ui';

interface Props {
  policies: ActionPolicy[]; entries: AuditEntry[] | null; canEdit: boolean; now: Date;
  onChange: (p: ActionPolicy) => void;
}
export function PermissionMatrix({ policies, entries, canEdit, now, onChange }: Props) {
  const { t } = useTranslation('aigov'); const f = useFormat();
  return (
    <section className={card} aria-labelledby="rules-h">
      <h2 id="rules-h" className="text-base font-semibold">{t('rules.title')}</h2>
      <p className="mb-3 text-sm text-[rgb(var(--text-secondary))]">{canEdit ? t('rules.hint') : t('rules.readOnly')}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead><tr className="text-xs text-[rgb(var(--text-secondary))]">
            <th scope="col" className="py-2 pe-3 text-start font-medium">{t('rules.action')}</th>
            <th scope="col" className="py-2 pe-3 text-start font-medium">{t('rules.level')}</th>
            <th scope="col" className="py-2 pe-3 text-start font-medium">{t('rules.cap')}</th>
            <th scope="col" className="py-2 text-start font-medium">{t('rules.whatIfTitle')}</th>
          </tr></thead>
          <tbody>
            {policies.map((p) => {
              const w = entries ? whatIf(entries, p, p.level, now) : null;
              const isCents = p.capUnit === 'cents';
              return (
                <tr key={p.type} className="border-t border-[rgb(var(--border-default))] align-top">
                  <th scope="row" className="py-3 pe-3 text-start font-medium">
                    {p.label}
                  </th>
                  <td className="py-2 pe-3">
                    <fieldset disabled={!canEdit} className="inline-flex gap-1">
                      <legend className="sr-only">{p.label}</legend>
                      {LEVELS.map((l) => {
                        const id = `lv-${p.type}-${l}`;
                        const locked = clampLevel(p, l) !== l;
                        return (
                          <span key={l}>
                            <input id={id} type="radio" name={`lv-${p.type}`} className="peer sr-only" checked={p.level === l}
                              disabled={locked} onChange={() => onChange({ ...p, level: clampLevel(p, l) })} />
                            <label htmlFor={id} title={locked ? t('rules.locked') : undefined}
                              className={cx('inline-flex min-h-11 cursor-pointer items-center rounded-[8px] border border-[rgb(var(--border-strong))] px-3 text-sm',
                                'peer-checked:border-[rgb(var(--cta-text))] peer-checked:bg-[rgb(var(--cta-subtle))] peer-checked:text-[rgb(var(--cta-text))]',
                                'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[rgb(var(--focus-ring))]',
                                'peer-disabled:cursor-not-allowed peer-disabled:bg-[rgb(var(--disabled-bg))] peer-disabled:text-[rgb(var(--disabled-fg))]')}>
                              {t(`rules.levels.${l}`)}
                            </label>
                          </span>
                        );
                      })}
                    </fieldset>
                    {p.maxLevel !== 'auto' && <p className="mt-1 text-xs text-[rgb(var(--text-muted))]">{t('rules.locked')}</p>}
                  </td>
                  <td className="py-2 pe-3">
                    <label className="flex items-center gap-2">
                      <span className="sr-only">{t('rules.cap')} · {p.label}</span>
                      <input key={p.cap ?? 'none'} type="number" min={0} step={isCents ? 0.01 : 1} inputMode="decimal" disabled={!canEdit}
                        placeholder="—" className={cx(field, 'w-24 tabular-nums')} defaultValue={p.cap === null ? '' : isCents ? p.cap / 100 : p.cap}
                        onBlur={(e) => {
                          const raw = e.currentTarget.value.trim();
                          const v = Number(raw);
                          if (!Number.isFinite(v) || v < 0) { e.currentTarget.value = ''; return; }
                          const next = raw === '' || v === 0 ? null : isCents ? Math.round(v * 100) : Math.max(1, Math.round(v));
                          if (next !== p.cap) onChange({ ...p, cap: next });
                        }} />
                      <span className="text-xs text-[rgb(var(--text-secondary))]">{t(`rules.capUnit.${p.capUnit}`)}</span>
                    </label>
                  </td>
                  <td className="py-3 text-[rgb(var(--text-secondary))]">
                    {w === null ? '—' : w.total === 0 ? t('rules.whatIfNone')
                      : t('rules.whatIf', { auto: f.num(w.auto), queue: f.num(w.queue), total: f.num(w.total) })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
