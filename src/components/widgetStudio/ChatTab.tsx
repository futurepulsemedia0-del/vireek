import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Switch';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { useToast } from '@/contexts/ToastContext';
import { LIMITS, friendlySaveError, normalizeSettings, type ChatWidgetRow } from '@/lib/chatWidget';
import { fetchChatWidget, saveChatWidget } from '@/lib/chatWidgetApi';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { EditLink, Gate, Panel, inputCls } from './parts';
import type { StudioData } from './useStudioData';

function ChatForm({ row, ownerId, data }: { row: ChatWidgetRow | null; ownerId: string; data: StudioData }) {
  const { t } = useStudioT();
  const { toast } = useToast();
  const base = normalizeSettings(row);
  const [greeting, setGreeting] = useState(base.greeting);
  const [enabled, setEnabled] = useState(base.enabled);
  const [saving, setSaving] = useState(false);
  const invalid = !greeting.trim() || greeting.trim().length > LIMITS.greeting;
  const dirty = !row || greeting !== base.greeting || enabled !== base.enabled;

  const save = async () => {
    setSaving(true);
    try {
      // Re-read first so a change made on the full settings page is not overwritten.
      const latest = normalizeSettings(await fetchChatWidget(ownerId));
      await saveChatWidget(ownerId, { ...latest, greeting, enabled });
      toast(t('common.saved'), 'success');
      data.chat.reload();
    } catch (err) {
      toast(friendlySaveError(err, t('common.saveFailed')), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title={t('chat.title')}>
        <textarea rows={3} maxLength={LIMITS.greeting} value={greeting} onChange={(e) => setGreeting(e.target.value)} aria-label={t('chat.title')} aria-invalid={invalid} className={inputCls} />
        {invalid && <p role="alert" className="text-xs text-danger-text">{t('chat.invalid', { max: LIMITS.greeting })}</p>}
        <Switch label={t('chat.enabled')} checked={enabled} onChange={setEnabled} />
        <Button size="sm" loading={saving} disabled={invalid || !dirty} onClick={save}>{t('common.save')}</Button>
        {data.activity.data && (
          <p className="text-xs text-text-secondary">{t('chat.messages', { recent: data.activity.data.last7Days, total: data.activity.data.total })}</p>
        )}
        <EditLink to="/dashboard/settings/chat-widget" />
      </Panel>
      <Panel title={t('chat.preview')}>
        <div className="flex min-h-[280px] flex-col justify-end gap-3 rounded-xl border border-border-strong p-5">
          <SarahOrb state={enabled ? 'speaking' : 'offline'} size={48} />
          <p className="max-w-[280px] whitespace-pre-wrap break-words rounded-xl border border-accent-subtle-border bg-accent-subtle p-3 text-sm text-text-primary">{greeting}</p>
        </div>
      </Panel>
    </div>
  );
}

export function ChatTab({ data, ownerId }: { data: StudioData; ownerId: string }) {
  return <Gate source={data.chat}>{(row) => <ChatForm key={row?.updated_at ?? 'new'} row={row} ownerId={ownerId} data={data} />}</Gate>;
}
