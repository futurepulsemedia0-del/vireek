import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field, Pill, fieldCls, panelCls } from '@/components/acquisitions/acquisitionUi';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { useMaT } from '@/i18n/maWorkspaceNamespace';
import { todayIso } from '@/lib/acquisitions';
import { captureError } from '@/lib/sentry';
import { AGREEMENT_STAGE, CLOSED_STAGE, DILIGENCE_STAGE, SOURCES, STAGES, toCents, type Source, type Target } from '@/lib/maWorkspace';
import { closeTarget, createTarget, deleteTarget, updateTarget } from '@/lib/maWorkspaceApi';
import { heroCls, money } from './shared';

const EMPTY = { name: '', source: 'direct' as Source, owner: '', ask: '', revenue: '', ebitda: '', overlap: false };

export function PipelineTab({ ownerId, targets, reload }: { ownerId: string; targets: Target[]; reload: () => Promise<void> }) {
  const { t, language } = useMaT();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: 'close' | 'delete'; target: Target } | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || el?.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(el?.tagName ?? '')) return;
      e.preventDefault();
      search.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      toast(t('saved'), 'success');
      return true;
    } catch (e) {
      captureError(e, { page: 'ma-workspace' });
      toast(t('saveError'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!form) return;
    const ask = toCents(form.ask), revenue = toCents(form.revenue), ebitda = toCents(form.ebitda);
    const name = form.name.trim();
    if (!name || name.length > 120 || targets.some((x) => x.name.trim().toLowerCase() === name.toLowerCase())) return setError(t('badName'));
    if (ask === undefined || revenue === undefined || ebitda === undefined || (ask ?? 0) < 0 || (revenue ?? 0) < 0) return setError(t('badMoney'));
    setError('');
    const ok = await run(() => createTarget({
      name, source: form.source, ownerLabel: form.owner.trim() || null, askCents: ask,
      revenueCents: revenue, ebitdaCents: ebitda, competitorOverlap: form.overlap,
    }));
    if (ok) setForm(null);
  };

  const onConfirm = async () => {
    if (!confirm) return;
    const { kind, target } = confirm;
    setConfirm(null);
    let acquisitionId = '';
    const ok = await run(async () => {
      if (kind === 'delete') await deleteTarget(target.id, ownerId);
      else acquisitionId = await closeTarget(target.id, todayIso());
    });
    if (ok && acquisitionId) navigate(`/dashboard/acquisitions/${acquisitionId}`);
  };

  const rows = targets.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()));
  const text = (key: 'name' | 'owner' | 'ask' | 'revenue' | 'ebitda', label: string) => form && (
    <Field label={label}>
      <input className={fieldCls} value={form[key]} maxLength={key === 'name' ? 120 : 80} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </Field>
  );

  return (
    <div className="space-y-4">
      <section className={panelCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary">{t('targets', { count: targets.length })}</p>
          <Button onClick={() => { setForm(form ? null : EMPTY); setError(''); }} aria-expanded={form !== null}>{form ? t('cancel') : t('add')}</Button>
        </div>
        {form && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {text('name', t('target'))}
            {text('owner', t('owner'))}
            <Field label={t('src')}>
              <select className={fieldCls} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as Source })}>
                {SOURCES.map((s) => <option key={s} value={s}>{t(`source.${s}`)}</option>)}
              </select>
            </Field>
            {text('ask', t('ask'))}
            {text('revenue', t('revenue'))}
            {text('ebitda', t('ebitda'))}
            <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" checked={form.overlap} onChange={(e) => setForm({ ...form, overlap: e.target.checked })} />
              {t('overlap')}
            </label>
            {error && <p role="alert" className="text-sm text-danger sm:col-span-2 lg:col-span-3">{error}</p>}
            <div><Button onClick={() => void submit()} disabled={busy}>{t('add')}</Button></div>
          </div>
        )}
        <div className="mt-4">
          <Field label={t('search')}><input ref={search} type="search" className={fieldCls} value={q} onChange={(e) => setQ(e.target.value)} /></Field>
          <p className="sr-only" role="status">{q ? t('results', { count: rows.length }) : ''}</p>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <caption className="sr-only">{t('tabs.pipeline')}</caption>
            <thead>
              <tr className="border-b border-border text-xs text-text-secondary">
                {['target', 'owner', 'stageLabel'].map((k) => <th key={k} scope="col" className="px-3 py-2 text-start font-medium">{t(k)}</th>)}
                <th scope="col" className="px-3 py-2 text-end font-medium">{t('ask')}</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">{t('state')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} className="border-b border-border align-middle">
                  <td className="px-3 py-2.5"><span className="font-semibold text-text-primary">{x.name}</span><span className="block text-xs text-text-secondary">{t(`source.${x.source}`)}</span></td>
                  <td className="px-3 py-2.5 text-text-primary">{x.ownerLabel ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    {x.stage === CLOSED_STAGE ? <Pill tone="good">{t('stage.closed')}</Pill> : (
                      <select className={fieldCls} aria-label={`${t('stageLabel')}: ${x.name}`} value={x.stage} disabled={busy}
                        onChange={(e) => void run(() => updateTarget(x.id, ownerId, { stage: Number(e.target.value) }))}>
                        {STAGES.slice(0, CLOSED_STAGE).map((s, i) => <option key={s} value={i}>{t(`stage.${s}`)}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-end tabular-nums text-text-primary">{money(x.askCents, language)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {x.stage === DILIGENCE_STAGE && <Pill tone="warn">{t('tabs.diligence')}</Pill>}
                      {x.competitorOverlap && <Pill tone="bad">{t('overlap')}</Pill>}
                      {x.stage === AGREEMENT_STAGE && <Button onClick={() => setConfirm({ kind: 'close', target: x })} disabled={busy}>{t('close')}</Button>}
                      <button type="button" className="focus-ring min-h-11 rounded-control px-2 text-xs font-medium text-danger" onClick={() => setConfirm({ kind: 'delete', target: x })}>{t('delete')}</button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-text-secondary">{t(targets.length ? 'noresult' : 'empty')}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {STAGES.slice(0, CLOSED_STAGE).map((s, i) => (
          <div key={s} className={panelCls}>
            <p className="text-xs text-text-secondary">{t(`stage.${s}`)}</p>
            <p className={heroCls}>{targets.filter((x) => x.stage === i).length}</p>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'close' ? t('closeTitle') : t('deleteTitle')}
        description={t(confirm?.kind === 'close' ? 'closeBody' : 'deleteBody', { name: confirm?.target.name ?? '' })}
        confirmLabel={confirm?.kind === 'close' ? t('close') : t('delete')}
        onConfirm={() => void onConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
