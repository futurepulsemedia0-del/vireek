import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Checkbox } from '@/components/ui/Checkbox';
import { Switch } from '@/components/ui/Switch';
import { Card } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { StatusDot } from '@/components/ui/StatusDot';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { SARAH_STATES } from '@/components/sarah/sarahOrb.logic';
import { Section, Specimen } from './parts';
import { STUDIO_NS } from './i18n';

export const COMPONENT_COUNT = 11;

export function ComponentsSection({ revision }: { revision: string }) {
  const { t } = useTranslation(STUDIO_NS);
  const [checked, setChecked] = useState(true);
  const [on, setOn] = useState(false);
  const spec = { revision };

  return (
    <Section id="components" lead={t('lead.components')}>
      <Specimen {...spec} name="Button" selector="button" states="primary, secondary, ghost, danger, link, loading, disabled">
        {(['primary', 'secondary', 'ghost', 'danger', 'link'] as const).map((v) => <Button key={v} variant={v}>{t('demo.action')}</Button>)}
        <Button loading>{t('demo.action')}</Button>
        <Button disabled>{t('demo.disabled')}</Button>
      </Specimen>
      <Specimen {...spec} name="Input" selector="input" states="default, focus, error, disabled">
        <div className="w-60"><Input label={t('demo.field')} /></div>
        <div className="w-60"><Input label={t('demo.field')} error={t('demo.error')} /></div>
        <div className="w-60"><Input label={t('demo.field')} disabled /></div>
      </Specimen>
      <Specimen {...spec} name="Select" selector="select" states="default, focus, error, disabled">
        <div className="w-60"><Select label={t('theme')}><option>{t('desktop')}</option><option>{t('mobile')}</option></Select></div>
      </Specimen>
      <Specimen {...spec} name="Checkbox" selector="input" states="unchecked, checked, indeterminate, disabled">
        <Checkbox label={t('demo.choice')} checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <Checkbox label={t('demo.disabled')} disabled />
      </Specimen>
      <Specimen {...spec} name="Switch" selector='[role="switch"]' states="off, on, loading, disabled">
        <Switch label={t('demo.choice')} checked={on} onChange={setOn} />
      </Specimen>
      <Specimen {...spec} name="Card" selector="div" states="static, interactive, selected, error">
        <Card padding="sm" interactive={false}>{t('demo.field')}</Card>
        <Card padding="sm" interactive={false} error>{t('demo.error')}</Card>
      </Specimen>
      <Specimen {...spec} name="Stat" selector="div" states="value, loading, with definition">
        <Stat label={t('stat.decisions')} value="—" />
        <Stat label={t('stat.decisions')} value="—" loading />
      </Specimen>
      <Specimen {...spec} name="StatusDot" selector="span" states="neutral, success, warning, danger, live">
        {(['neutral', 'success', 'warning', 'danger', 'live'] as const).map((tone) => <StatusDot key={tone} tone={tone} label={tone} />)}
      </Specimen>
      <Specimen {...spec} name="EmptyState" selector="div" states="no-data, no-results, no-permission, load-failed">
        <EmptyState compact title={t('demo.emptyTitle')} description={t('demo.emptyBody')} />
      </Specimen>
      <Specimen {...spec} name="Skeleton" selector="div" states="loading">
        <Skeleton className="h-5 w-60" />
      </Specimen>
      <Specimen {...spec} name="SarahOrb" selector="svg" states={SARAH_STATES.join(', ')}>
        {SARAH_STATES.map((state) => (
          <span key={state} className="flex flex-col items-center gap-1 text-xs text-text-secondary">
            <SarahOrb state={state} size={32} />
            <span dir="ltr">{state}</span>
          </span>
        ))}
      </Specimen>
    </Section>
  );
}
