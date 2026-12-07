/**
 * Staff view — /staff/corporate-data-room (wrapped in <StaffRoute>). Vireek staff only.
 * Vireek's own diligence folder: status, owner role, evidence (links and private files) and a readiness score.
 * Data: corporate_data_room_items + private bucket corporate-data-room (RLS: is_vireek_staff).
 * Pure logic: src/lib/corporateDataRoom.ts. Schema: supabase/migrations/20290314000001_corporate_data_room.sql.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useCorporateDataRoomT } from '@/i18n/corporateDataRoomNamespace';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import {
  CorporateDrApiError, attachFile, createCustomItem, detachFile, fetchItems, openFile, saveLinks, updateItem,
} from '@/lib/corporateDataRoomApi';
import {
  DATA_ROOM_CATEGORIES, DATA_ROOM_STATUSES, LIMITS, addLink, draftFromItem, evidenceCount, groupByCategory,
  isOverdue, scoreCorporateDataRoom, validateDraft,
  type CorporateItem, type DataRoomCategory, type DataRoomStatus, type DraftErrors, type ItemDraft,
} from '@/lib/corporateDataRoom';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';
const todayUtc = () => new Date().toISOString().slice(0, 10);

function errorKey(code: CorporateDrApiError['code']): string {
  return code === 'forbidden' ? 'item.saveForbidden' : code === 'invalid' ? 'item.saveInvalid' : code === 'file_size' ? 'errors.file_size' : code === 'file_type' ? 'errors.file_type' : code === 'file_limit' ? 'errors.limit' : 'item.saveFailed';
}

interface ItemCardProps {
  item: CorporateItem;
  today: string;
  onChanged: () => Promise<void>;
}

function ItemCard({ item, today, onChanged }: ItemCardProps) {
  const { t, language } = useCorporateDataRoomT();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ItemDraft>(() => draftFromItem(item));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [busy, setBusy] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const date = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }), [language]);
  const day = (d: string) => date.format(new Date(`${d}T00:00:00Z`));
  const overdue = isOverdue(item, today);

  const run = async (fn: () => Promise<void>, okKey: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      toast(t(okKey), 'success');
      await onChanged();
    } catch (e) {
      toast(t(errorKey(e instanceof CorporateDrApiError ? e.code : 'unknown')), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const result = validateDraft(draft, item);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    void run(() => updateItem(item.id, result.patch), 'item.saved');
  };

  const onAddLink = (e: FormEvent) => {
    e.preventDefault();
    const result = addLink(item.file_links, { label: linkLabel, url: linkUrl });
    if (!result.ok) {
      setLinkError(result.error === 'secret' ? 'errors.secret' : `errors.${result.error}`);
      return;
    }
    setLinkError(null);
    void run(() => saveLinks(item.id, result.links), 'links.added').then(() => { setLinkLabel(''); setLinkUrl(''); });
  };

  const onOpenFile = async (path: string) => {
    try {
      const url = await openFile(item, path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast(t('files.openFailed'), 'error');
    }
  };

  const onPickFile = (file: File | undefined) => {
    if (!file) return;
    void run(() => attachFile(item, file), 'files.attached').finally(() => { if (fileRef.current) fileRef.current.value = ''; });
  };

  return (
    <Card padding="sm" interactive={false}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-text-primary">{item.title}{item.is_custom && <span className="ms-2 text-xs text-text-secondary">{t('item.custom')}</span>}</p>
          {item.hint && <p className="text-xs text-text-secondary">{item.hint}</p>}
          <p className="mt-1 text-xs text-text-secondary">
            {t(`statuses.${item.status}`)} · {item.owner_role ?? t('item.ownerNone')} · {evidenceCount(item)} {t('item.evidence').toLowerCase()}
            {item.due_on ? ` · ${t('item.dueOn', { date: day(item.due_on) })}` : ''}
            {item.reviewed_on ? ` · ${t('item.reviewed', { date: day(item.reviewed_on) })}` : ''}
          </p>
          {overdue && <p role="status" className="text-xs text-danger">{t('summary.overdue')}</p>}
        </div>
        <Button size="xs" variant="secondary" aria-expanded={open} onClick={() => { setOpen((v) => !v); setDraft(draftFromItem(item)); setErrors({}); }}>
          {t(open ? 'item.close' : 'item.edit')}
        </Button>
      </div>

      {open && (
        <div className="mt-4 space-y-5 border-t border-border pt-4">
          <form onSubmit={onSave} noValidate className="grid gap-4 md:grid-cols-2">
            <Select label={t('item.status')} value={draft.status} error={errors.status ? t(`errors.${errors.status}`) : undefined}
              onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as DataRoomStatus }))}>
              {DATA_ROOM_STATUSES.map((s) => <option key={s.key} value={s.key}>{t(`statuses.${s.key}`)}</option>)}
            </Select>
            <Input label={t('item.owner')} helperText={t('item.ownerHelp')} value={draft.ownerRole} maxLength={LIMITS.ownerRole + 20}
              error={errors.ownerRole ? t(`errors.${errors.ownerRole}`) : undefined} onChange={(e) => setDraft((d) => ({ ...d, ownerRole: e.target.value }))} />
            <Input label={t('item.due')} type="date" value={draft.dueOn} min={LIMITS.minDate}
              error={errors.dueOn ? t(`errors.${errors.dueOn}`) : undefined} onChange={(e) => setDraft((d) => ({ ...d, dueOn: e.target.value }))} />
            <div className="md:col-span-2">
              <Textarea label={t('item.note')} helperText={t('item.noteHelp')} rows={3} value={draft.note}
                error={errors.note ? t(`errors.${errors.note}`) : undefined} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" loading={busy} loadingLabel={t('item.saving')}>{t('item.save')}</Button>
            </div>
          </form>

          <section aria-label={t('links.title')} className="space-y-2">
            <h4 className="text-sm font-medium text-text-primary">{t('links.title')}</h4>
            {item.file_links.length === 0 && <p className="text-xs text-text-secondary">{t('item.evidenceNone')}</p>}
            <ul className="space-y-1">
              {item.file_links.map((l) => (
                <li key={l.url} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  {l.url.startsWith('https://')
                    ? <a className="text-accent underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>
                    : <span className="text-text-primary">{l.label} <span className="text-xs text-text-secondary">({l.url})</span></span>}
                  <Button size="xs" variant="ghost" disabled={busy} onClick={() => void run(() => saveLinks(item.id, item.file_links.filter((x) => x.url !== l.url)), 'links.removed')}>
                    {t('links.remove')}
                  </Button>
                </li>
              ))}
            </ul>
            <form onSubmit={onAddLink} noValidate className="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end">
              <Input label={t('links.label')} value={linkLabel} maxLength={LIMITS.linkLabel + 20} onChange={(e) => setLinkLabel(e.target.value)} />
              <Input label={t('links.url')} helperText={t('links.urlHelp')} value={linkUrl} maxLength={LIMITS.linkUrl + 20}
                error={linkError ? t(linkError) : undefined} onChange={(e) => setLinkUrl(e.target.value)} />
              <Button type="submit" variant="secondary" disabled={busy}>{t('links.add')}</Button>
            </form>
          </section>

          <section aria-label={t('files.title')} className="space-y-2">
            <h4 className="text-sm font-medium text-text-primary">{t('files.title')}</h4>
            <p className="text-xs text-text-secondary">{t('files.help')}</p>
            <ul className="space-y-1">
              {item.private_files.map((f) => (
                <li key={f.path} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-text-primary">{f.name} <span className="text-xs text-text-secondary">{t('files.size', { size: (f.size_bytes / 1_048_576).toFixed(1) })}</span></span>
                  <span className="flex gap-2">
                    <Button size="xs" variant="secondary" onClick={() => void onOpenFile(f.path)}>{t('files.open')}</Button>
                    <Button size="xs" variant="ghost" disabled={busy} onClick={() => void run(() => detachFile(item, f.path), 'files.removed')}>{t('files.remove')}</Button>
                  </span>
                </li>
              ))}
            </ul>
            <label className="block text-sm text-text-primary">
              <span className="sr-only">{t('files.attach')}</span>
              <input ref={fileRef} type="file" disabled={busy} className="block text-sm"
                accept=".pdf,.txt,.csv,.png,.jpg,.jpeg,.docx,.xlsx,.pptx" onChange={(e) => onPickFile(e.target.files?.[0])} />
            </label>
          </section>
        </div>
      )}
    </Card>
  );
}

export function StaffCorporateDataRoomPage() {
  const { t } = useCorporateDataRoomT();
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>('loading');
  const [items, setItems] = useState<CorporateItem[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<DataRoomCategory>('financial');
  const [newWeight, setNewWeight] = useState<1 | 2 | 3>(2);
  const [newError, setNewError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const today = todayUtc();

  const refresh = useCallback(async () => {
    try {
      setItems(await fetchItems());
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof CorporateDrApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    setLoad('loading');
    void refresh();
  }, [refresh]);

  const readiness = useMemo(() => scoreCorporateDataRoom(items, today), [items, today]);
  const groups = useMemo(() => groupByCategory(items), [items]);

  const onAdd = async (e: FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (title.length < 1 || title.length > LIMITS.title) {
      setNewError(t('add.invalidTitle'));
      return;
    }
    setNewError(null);
    setAdding(true);
    try {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
      await createCustomItem({ item_key: `custom-${slug}-${Date.now().toString(36)}`, category: newCategory, title, weight: newWeight });
      toast(t('add.added'), 'success');
      setNewTitle('');
      await refresh();
    } catch {
      toast(t('add.failed'), 'error');
    } finally {
      setAdding(false);
    }
  };

  if (load === 'loading') return <main className="mx-auto max-w-6xl p-4 sm:p-6" aria-busy="true"><SkeletonPage /></main>;

  if (load === 'forbidden' || load === 'error') {
    const forbidden = load === 'forbidden';
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState
          icon={AlertTriangle}
          variant={forbidden ? 'no-permission' : 'load-failed'}
          title={t(forbidden ? 'page.forbiddenTitle' : 'page.loadFailedTitle')}
          description={t(forbidden ? 'page.forbiddenBody' : 'page.loadFailedBody')}
          action={forbidden ? undefined : { label: t('page.retry'), onClick: () => { setLoad('loading'); void refresh(); } }}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('page.title')} context={t('page.subtitle')} />

      <section aria-labelledby="cdr-summary" className="space-y-4">
        <h2 id="cdr-summary" className="text-base font-semibold text-text-primary">{t('summary.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Card padding="md" interactive={false} className="lg:col-span-2">
            <h3 className="text-sm text-text-secondary">{t('summary.score')}</h3>
            <p className="mt-1 text-3xl font-semibold text-text-primary">{readiness.score === null ? '—' : `${readiness.score}%`}</p>
            <p className="text-xs text-text-secondary">{readiness.band ? t(`summary.bands.${readiness.band}`) : t('summary.scoreNone')}</p>
          </Card>
          {([
            ['summary.ready', readiness.ready],
            ['summary.inProgress', readiness.inProgress],
            ['summary.notStarted', readiness.notStarted],
            ['summary.overdue', readiness.overdue.length],
          ] as const).map(([k, v]) => (
            <Card key={k} padding="md" interactive={false}>
              <h3 className="text-sm text-text-secondary">{t(k)}</h3>
              <p className="mt-1 text-2xl font-semibold text-text-primary">{v}</p>
            </Card>
          ))}
        </div>
        <p className="text-xs text-text-secondary">{t('summary.scoreNote')} {t('summary.notApplicable')}: {readiness.notApplicable}.</p>

        <Card padding="sm" interactive={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <caption className="sr-only">{t('summary.categories')}</caption>
              <thead>
                <tr className="text-text-secondary">
                  {(['category', 'score', 'ready', 'total'] as const).map((c) => <th key={c} scope="col" className="px-3 py-2 text-start font-medium">{t(`summary.cols.${c}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {readiness.categories.filter((c) => c.total > 0).map((c) => (
                  <tr key={c.category} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{t(`categories.${c.category}`)}</th>
                    <td className="px-3 py-2">{c.score === null ? '—' : `${c.score}%`}</td>
                    <td className="px-3 py-2">{c.ready}</td>
                    <td className="px-3 py-2">{c.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      {groups.length === 0 ? (
        <EmptyState compact icon={AlertTriangle} title={t('item.evidenceNone')} />
      ) : (
        groups.map((g) => (
          <section key={g.category} aria-labelledby={`cdr-${g.category}`} className="space-y-3">
            <h2 id={`cdr-${g.category}`} className="text-base font-semibold text-text-primary">{t(`categories.${g.category}`)}</h2>
            <ul className="space-y-3">
              {g.items.map((i) => <li key={i.id}><ItemCard item={i} today={today} onChanged={refresh} /></li>)}
            </ul>
          </section>
        ))
      )}

      <section aria-labelledby="cdr-add">
        <Card padding="md" interactive={false}>
          <h2 id="cdr-add" className="mb-4 text-base font-semibold text-text-primary">{t('add.title')}</h2>
          <form onSubmit={(e) => void onAdd(e)} noValidate className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-3">
              <Input label={t('add.itemTitle')} value={newTitle} maxLength={LIMITS.title + 20} error={newError ?? undefined} onChange={(e) => setNewTitle(e.target.value)} required />
            </div>
            <Select label={t('add.category')} value={newCategory} onChange={(e) => setNewCategory(e.target.value as DataRoomCategory)}>
              {DATA_ROOM_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(`categories.${c.key}`)}</option>)}
            </Select>
            <Select label={t('add.weight')} value={String(newWeight)} onChange={(e) => setNewWeight(Number(e.target.value) as 1 | 2 | 3)}>
              {(['1', '2', '3'] as const).map((w) => <option key={w} value={w}>{t(`add.weights.${w}`)}</option>)}
            </Select>
            <div className="flex items-end">
              <Button type="submit" loading={adding} loadingLabel={t('item.saving')}>{t('add.submit')}</Button>
            </div>
          </form>
        </Card>
      </section>
    </main>
  );
}
