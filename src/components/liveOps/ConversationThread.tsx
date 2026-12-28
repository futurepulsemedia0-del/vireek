import { useCallback, useEffect, useRef, useState } from 'react';
import { AiAssistPanel } from '@/components/inbox/AiAssistPanel';
import { RichCardView } from '@/components/inbox/RichMessageParts';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { replyWindow, suggestDmReply } from '@/lib/dmChannels';
import { useRealtimeSubscription } from '@/lib/realtime';
import { fetchMessages, formatMessageTime, messagesTableFor, sendReply, type UnifiedConversation, type UnifiedMessage } from '@/lib/unifiedInbox';

/**
 * One conversation with its reply box. Mount with key={channel:id} so a draft
 * can never travel from one customer to another.
 */
export function ConversationThread({ conversation, onSent }: { conversation: UnifiedConversation; onSent: () => void }) {
  const { t } = useLiveOpsT();
  const { user } = useAuth();
  const { toast } = useToast();
  const { channel, id } = conversation;
  const [messages, setMessages] = useState<UnifiedMessage[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [aiDraft, setAiDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setMessages(await fetchMessages(channel, id));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [channel, id]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSubscription({
    channelName: `live-ops-thread-${id}`,
    table: messagesTableFor(channel),
    event: 'INSERT',
    filter: `conversation_id=eq.${id}`,
    onChange: () => void load(),
  });

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const blocked = conversation.optedOut
    ? t('thread.optedOut')
    : conversation.closedByCustomer
      ? t('thread.closed')
      : !replyWindow(channel, conversation.lastInboundAt).open
        ? t('thread.window')
        : channel === 'whatsapp' || channel === 'instagram'
          ? t('thread.noReply')
          : null;

  const send = async () => {
    const body = text.trim();
    if (!body || !user || blocked || inFlight.current) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const result = await sendReply(channel, id, body, user.id);
      if (!result.ok) {
        setError(result.error ?? t('thread.sendFailed'));
        return;
      }
      setText('');
      setAiDraft(false);
      toast(t('thread.sent'), 'success');
      await load();
      onSent();
    } catch {
      setError(t('thread.sendFailed'));
    } finally {
      inFlight.current = false;
      setSending(false);
      setConfirming(false);
    }
  };

  const suggest = async () => {
    setSuggesting(true);
    setError(null);
    try {
      const result = await suggestDmReply(id);
      if (result.ok && result.draft) {
        setText(result.draft);
        setAiDraft(true);
        setConfirming(false);
      } else {
        setError(result.error ?? t('thread.sendFailed'));
      }
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {(channel === 'sms' || channel === 'email') && <AiAssistPanel channel={channel} conversationId={id} onChanged={() => void load().then(onSent)} />}

      <div ref={scroller} tabIndex={0} role="log" aria-label={t('thread.label')} className="focus-ring flex max-h-96 flex-col gap-2.5 overflow-y-auto rounded-inset p-1">
        {state === 'loading' && <p className="text-sm text-text-secondary">{t('thread.loading')}</p>}
        {state === 'error' && <p role="alert" className="text-sm text-danger">{t('thread.loadError')}</p>}
        {state === 'ready' && messages.length === 0 && <p className="text-sm text-text-secondary">{t('thread.none')}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-surface px-3 py-2 text-sm ${m.direction === 'outbound' ? 'self-end border border-cta/30 bg-cta/10' : 'self-start bg-bg-tertiary'}`}>
            <p className="text-xs text-text-secondary">
              {m.direction === 'outbound' ? t('thread.you') : conversation.customerLabel} <time dateTime={m.createdAt} className="ms-2 tabular-nums">{formatMessageTime(m.createdAt)}</time>
            </p>
            {m.card ? <RichCardView card={m.card} outbound={m.direction === 'outbound'} /> : <p dir="auto" className="whitespace-pre-wrap break-words text-text-primary">{m.body}</p>}
          </div>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {blocked ? (
        <p role="status" className="rounded-inset border border-border bg-bg-tertiary px-3 py-2 text-sm text-text-secondary">{blocked}</p>
      ) : (
        <div className="rounded-surface border border-dashed border-cta/50 p-3">
          {aiDraft && <p className="mb-2 text-xs text-text-secondary">{t('thread.draftNote')}</p>}
          <textarea
            dir="auto"
            rows={3}
            value={text}
            aria-label={t('thread.reply')}
            placeholder={t('thread.reply')}
            onChange={(e) => {
              setText(e.target.value);
              setConfirming(false);
            }}
            className="focus-ring w-full resize-y rounded-control border border-border bg-bg-primary p-2 text-sm text-text-primary"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void send()} loading={sending} disabled={!text.trim()}>
              {confirming ? t('thread.confirm', { to: conversation.customerLabel }) : t('thread.send')}
            </Button>
            {(channel === 'telegram' || channel === 'messenger') && (
              <Button type="button" size="sm" variant="secondary" onClick={() => void suggest()} loading={suggesting}>
                {t('thread.suggest')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
