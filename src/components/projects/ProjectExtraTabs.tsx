import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/installProjects';
import { countOpenPunchItems } from '@/lib/punchListApi';
import { closeoutLock, useTx } from '@/lib/projectCockpit';
import { Pill, SectionHeader, panelClass, useAction, type TabProps } from './projectUi';

interface Sub { id: string; name: string; trade: string | null; insurance_expires: string; task: string | null }

function useRows<T>(table: string, projectId: string) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const res = await supabase.from(table).select('*').eq('project_id', projectId);
    setError(!!res.error);
    if (!res.error) setRows(res.data as T[]);
  }, [table, projectId]);
  useEffect(() => { void load(); }, [load]);
  return { rows, error, load };
}

async function check(q: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await q;
  if (error) throw new Error(error.message);
}

function Status({ error, loading, retry }: { error: boolean; loading: boolean; retry: () => void }) {
  const { tx } = useTx();
  if (error) return <div role="alert" className="flex items-center gap-3 text-sm text-danger">{tx('Could not load this section.', 'این بخش بارگذاری نشد.')}<Button size="sm" variant="secondary" onClick={retry}>{tx('Retry', 'تلاش دوباره')}</Button></div>;
  return loading ? <p role="status" className="text-sm text-text-secondary">{tx('Loading…', 'در حال بارگذاری…')}</p> : null;
}

export function SubcontractorsTab({ bundle, today }: TabProps) {
  const { tx } = useTx();
  const projectId = bundle.project.id;
  const { rows, error, load } = useRows<Sub>('project_subcontractors', projectId);
  const { busyKey, run } = useAction(load);
  const empty = { name: '', trade: '', insurance_expires: '' };
  const [form, setForm] = useState(empty);
  const [tasks, setTasks] = useState<Record<string, string>>({});
  const table = () => supabase.from('project_subcontractors');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run('add', () => check(table().insert({ project_id: projectId, name: form.name.trim(), trade: form.trade.trim() || null, insurance_expires: form.insurance_expires })), tx('Subcontractor added.', 'پیمانکار اضافه شد.'));
    if (ok) setForm(empty);
  };

  return (
    <div className="space-y-4">
      <SectionHeader title={tx('Subcontractors', 'پیمانکاران فرعی')} description={tx('Tasks are locked while insurance is expired.', 'با انقضای بیمه، واگذاری کار قفل است.')} />
      <form onSubmit={add} className={`${panelClass} grid gap-3 sm:grid-cols-4`}>
        <Input aria-label={tx('Company name', 'نام شرکت')} placeholder={tx('Company name', 'نام شرکت')} required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input aria-label={tx('Trade', 'تخصص')} placeholder={tx('Trade', 'تخصص')} maxLength={80} value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })} />
        <Input aria-label={tx('Insurance expiry date', 'تاریخ انقضای بیمه')} type="date" required value={form.insurance_expires} onChange={(e) => setForm({ ...form, insurance_expires: e.target.value })} />
        <Button type="submit" size="sm" disabled={busyKey !== null}>{tx('Add', 'افزودن')}</Button>
      </form>
      <Status error={error} loading={rows === null} retry={() => void load()} />
      {rows?.length === 0 && <p className="text-sm text-text-secondary">{tx('No subcontractors on this project yet.', 'هنوز پیمانکاری ثبت نشده است.')}</p>}
      {rows?.map((s) => {
        const expired = s.insurance_expires < today;
        const task = tasks[s.id] ?? s.task ?? '';
        return (
          <div key={s.id} className={`${panelClass} space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="me-auto text-sm font-semibold text-text-primary">{s.name}{s.trade ? ` · ${s.trade}` : ''}</p>
              <Pill tone={expired ? 'danger' : 'success'}>{expired ? tx('Insurance expired', 'بیمه منقضی شده') : tx('Insured until', 'بیمه معتبر تا')} {formatDate(s.insurance_expires)}</Pill>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="min-w-0 flex-1"><Input aria-label={`${tx('Task for', 'کار')} ${s.name}`} placeholder={tx('Assigned task', 'کار واگذارشده')} maxLength={200} disabled={expired} value={task} onChange={(e) => setTasks({ ...tasks, [s.id]: e.target.value })} /></div>
              <Button size="sm" disabled={expired || busyKey !== null} onClick={() => void run(s.id, () => check(table().update({ task: task.trim() || null }).eq('id', s.id)), tx('Task saved.', 'کار ذخیره شد.'))}>{tx('Save task', 'ذخیرهٔ کار')}</Button>
              <Input aria-label={`${tx('New insurance expiry for', 'انقضای جدید بیمهٔ')} ${s.name}`} type="date" value={s.insurance_expires} onChange={(e) => { const d = e.target.value; if (d) void run(s.id, () => check(table().update({ insurance_expires: d }).eq('id', s.id)), tx('Certificate date updated.', 'تاریخ بیمه به‌روز شد.')); }} />
              <Button size="sm" variant="ghost" disabled={busyKey !== null} onClick={() => { if (window.confirm(`${tx('Remove from this project:', 'حذف از این پروژه:')} ${s.name}`)) void run(s.id, () => check(table().delete().eq('id', s.id)), tx('Removed.', 'حذف شد.')); }}>{tx('Remove', 'حذف')}</Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const DOCS = [
  ['warranty', 'Warranty registered', 'گارانتی ثبت شد'], ['manual', 'Equipment manual filed', 'دفترچهٔ تجهیز بایگانی شد'], ['inspection', 'Inspection report attached', 'گزارش بازرسی پیوست شد'],
  ['signature', 'Customer signature', 'امضای مشتری'], ['invoice', 'Final invoice', 'فاکتور نهایی'], ['review', 'Review request', 'درخواست نظر'],
] as const;

export function CloseoutTab({ ownerId, bundle }: TabProps) {
  const { tx } = useTx();
  const projectId = bundle.project.id;
  const { rows, error, load } = useRows<{ item_key: string }>('project_closeout_items', projectId);
  const { busyKey, run } = useAction(load);
  const [openPunch, setOpenPunch] = useState<number | null>(null);
  useEffect(() => { countOpenPunchItems(ownerId, projectId).then(setOpenPunch).catch(() => setOpenPunch(null)); }, [ownerId, projectId]);
  const done = new Set(rows?.map((r) => r.item_key));

  const toggle = (key: string, on: boolean) => {
    const t = supabase.from('project_closeout_items');
    void run(key, () => check(on ? t.insert({ project_id: projectId, item_key: key }) : t.delete().eq('project_id', projectId).eq('item_key', key)));
  };

  return (
    <div className="space-y-4">
      <SectionHeader title={tx('Closeout', 'تحویل')} description={openPunch === null ? tx('Punch list status is unavailable.', 'وضعیت نواقص در دسترس نیست.') : `${openPunch} ${tx('punch item(s) still open.', 'مورد نقص باز است.')}`} />
      <Status error={error} loading={rows === null} retry={() => void load()} />
      {rows && (
        <ul className={`${panelClass} space-y-2`}>
          {DOCS.map(([key, en, faLabel]) => {
            const lock = closeoutLock(key, done, openPunch);
            const locked = lock !== null;
            return (
              <li key={key}>
                <label className="flex min-h-[40px] items-center gap-3 text-sm text-text-primary">
                  <input type="checkbox" className="focus-ring h-5 w-5" checked={done.has(key)} disabled={locked || busyKey !== null} onChange={(e) => toggle(key, e.target.checked)} />
                  {tx(en, faLabel)}
                  {locked && <span className="text-xs text-text-secondary">{lock === 'punch' ? tx('Close all punch items first', 'اول همهٔ نواقص را ببندید') : lock === 'signature' ? tx('Needs customer signature', 'امضای مشتری لازم است') : tx('Undo the final invoice first', 'اول فاکتور نهایی را بردارید')}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
