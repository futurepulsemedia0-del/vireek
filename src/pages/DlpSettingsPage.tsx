// src/pages/DlpSettingsPage.tsx
//
// /dashboard/data-protection: owner-only. Per-tenant policy for the outbound-content scanner (exports, reports, AI replies).
// The server validates and audits every save (set_dlp_policy). Weakening protection shows a warning first.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { SkeletonCardList } from '@/components/Skeleton';
import { useDlpT } from '@/i18n/dlpNamespace';
import {
  DLP_ACTIONS,
  DLP_CATEGORIES,
  DLP_SURFACES,
  isWeakening,
  listDlpEvents,
  loadDlpPolicy,
  parseExemptColumns,
  saveDlpPolicy,
  type DlpEventRow,
  type DlpPolicy,
} from '@/lib/dlpApi';
import { DEFAULT_POLICY, TYPE_CATEGORY, type DlpCategory, type DlpAction, type DlpSurface, type MaskStyle } from '../../supabase/functions/_shared/dlp/policy';

const clone = (p: DlpPolicy): DlpPolicy => JSON.parse(JSON.stringify(p)) as DlpPolicy;

export function DlpSettingsPage() {
  const { isOwner } = useAuth();
  const { toast } = useToast();
  const { t, language } = useDlpT();

  const [saved, setSaved] = useState<DlpPolicy>(DEFAULT_POLICY);
  const [draft, setDraft] = useState<DlpPolicy>(DEFAULT_POLICY);
  const [exemptText, setExemptText] = useState('');
  const [events, setEvents] = useState<DlpEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }), [language]);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [policy, ev] = await Promise.all([loadDlpPolicy(), listDlpEvents()]);
      setSaved(policy);
      setDraft(clone(policy));
      setExemptText(policy.exemptColumns.join('\n'));
      setEvents(ev);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    void load();
  }, [isOwner, load]);

  const parsedExempt = useMemo(() => parseExemptColumns(exemptText), [exemptText]);
  const candidate = useMemo<DlpPolicy>(() => ({ ...draft, exemptColumns: parsedExempt.columns }), [draft, parsedExempt]);
  const weakening = useMemo(() => isWeakening(saved, candidate), [saved, candidate]);
  const dirty = useMemo(() => JSON.stringify(candidate) !== JSON.stringify(saved), [candidate, saved]);

  const setAction = (s: DlpSurface, c: DlpCategory, a: DlpAction) => setDraft((d) => ({ ...d, actions: { ...d.actions, [s]: { ...d.actions[s], [c]: a } } }));
  const setStyle = (s: DlpSurface, v: MaskStyle) => setDraft((d) => ({ ...d, maskStyle: { ...d.maskStyle, [s]: v } }));

  const save = async () => {
    setSaving(true);
    try {
      const stored = await saveDlpPolicy(candidate);
      setSaved(stored);
      setDraft(clone(stored));
      setExemptText(stored.exemptColumns.join('\n'));
      toast(t('saved'), 'success');
    } catch {
      toast(t('saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const describeCounts = (counts: DlpEventRow['counts']) => {
    const byCategory = new Map<DlpCategory, number>();
    for (const [type, n] of Object.entries(counts) as Array<[keyof typeof TYPE_CATEGORY, number]>) {
      const cat = TYPE_CATEGORY[type];
      if (cat) byCategory.set(cat, (byCategory.get(cat) ?? 0) + n);
    }
    return [...byCategory.entries()].map(([c, n]) => `${t(`category.${c}`)} ×${n}`).join(' · ');
  };

  if (!isOwner) {
    return (
      <DashboardLayout activeLabel="Data protection">
        <div className="mx-auto max-w-2xl">
          <EmptyState icon={ShieldCheck} title={t('title')} description={t('ownerOnly')} />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout activeLabel="Data protection">
      <div className="mx-auto max-w-4xl space-y-8">
        <header>
          <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
          <p className="mt-1 max-w-3xl text-sm text-text-secondary">{t('intro')}</p>
          <p className="mt-2 max-w-3xl text-xs text-text-secondary">{t('defaultsNote')}</p>
        </header>

        {loading ? (
          <SkeletonCardList count={3} />
        ) : loadError ? (
          <p role="alert" className="text-sm text-danger">{t('loadError')}</p>
        ) : (
          <>
            <section className="rounded-surface border border-border bg-bg-secondary p-5">
              <Switch checked={draft.enabled} onChange={(v) => setDraft((d) => ({ ...d, enabled: v }))} label={t('enabled')} hint={t('enabledHint')} />
            </section>

            <section aria-labelledby="dlp-matrix" className={draft.enabled ? '' : 'opacity-60'}>
              <h2 id="dlp-matrix" className="mb-1 text-lg font-semibold text-text-primary">{t('matrix.caption')}</h2>
              <p className="mb-4 max-w-3xl text-xs text-text-secondary">{t('actionHelp')}</p>
              <div className="space-y-4">
                {DLP_CATEGORIES.map((c) => (
                  <fieldset key={c} disabled={!draft.enabled} className="rounded-surface border border-border bg-bg-secondary p-4">
                    <legend className="px-1 text-sm font-semibold text-text-primary">{t(`category.${c}`)}</legend>
                    <p className="mb-3 text-xs text-text-secondary">{t(`category.${c}Hint`)}</p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {DLP_SURFACES.map((s) => (
                        <Select key={s} label={t(`matrix.${s}`)} value={draft.actions[s][c]} onChange={(e) => setAction(s, c, e.target.value as DlpAction)}>
                          {DLP_ACTIONS.map((a) => (
                            <option key={a} value={a}>{t(`action.${a}`)}</option>
                          ))}
                        </Select>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            </section>

            <section className={`rounded-surface border border-border bg-bg-secondary p-5 ${draft.enabled ? '' : 'opacity-60'}`}>
              <h2 className="mb-3 text-sm font-semibold text-text-primary">{t('maskStyle.label')}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['export', 'report'] as const).map((s) => (
                  <Select key={s} label={t(`matrix.${s}`)} disabled={!draft.enabled} value={draft.maskStyle[s]} onChange={(e) => setStyle(s, e.target.value as MaskStyle)}>
                    <option value="last4">{t('maskStyle.last4')}</option>
                    <option value="full">{t('maskStyle.full')}</option>
                  </Select>
                ))}
              </div>
              <p className="mt-2 text-xs text-text-secondary">{t('maskStyle.note')}</p>

              <label htmlFor="dlp-exempt" className="mt-5 block text-sm font-semibold text-text-primary">{t('exempt.label')}</label>
              <textarea
                id="dlp-exempt"
                rows={3}
                disabled={!draft.enabled}
                value={exemptText}
                onChange={(e) => setExemptText(e.target.value)}
                aria-describedby="dlp-exempt-hint"
                className="focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary px-3 py-2 font-mono text-sm text-text-primary"
              />
              <p id="dlp-exempt-hint" className="mt-1 text-xs text-text-secondary">{t('exempt.hint')}</p>
              {parsedExempt.invalid.length > 0 ? <p role="alert" className="mt-1 text-xs text-danger">{t('exempt.invalid', { names: parsedExempt.invalid.join(', ') })}</p> : null}
            </section>

            {weakening ? (
              <p role="alert" className="rounded-control border border-warning/40 bg-warning-subtle px-4 py-3 text-sm text-text-primary">{t('weakening')}</p>
            ) : null}

            <div>
              <Button onClick={() => void save()} loading={saving} loadingLabel={t('saving')} disabled={!dirty}>
                {t('save')}
              </Button>
            </div>

            <section aria-labelledby="dlp-events">
              <h2 id="dlp-events" className="text-lg font-semibold text-text-primary">{t('events.title')}</h2>
              <p className="mb-3 text-xs text-text-secondary">{t('events.hint')}</p>
              {events.length === 0 ? (
                <p className="text-sm text-text-secondary">{t('events.empty')}</p>
              ) : (
                <ul className="divide-y divide-border rounded-surface border border-border bg-bg-secondary">
                  {events.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm">
                      <span className="text-text-primary">
                        <strong>{t(`events.${e.outcome}`)}</strong> · {t(`events.surface.${e.surface}`)}
                        {e.source ? <span className="text-text-secondary"> · {e.source}</span> : null}
                      </span>
                      <span className="text-xs text-text-secondary">{describeCounts(e.counts)} · {dateFmt.format(new Date(e.createdAt))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
