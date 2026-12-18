import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { streamAiChat } from '@/lib/aiStream';
import { useDemoT } from '@/i18n/demoNamespace';
import { DEMO_MESSAGE_MAX_CHARS, demoErrorKey, retryMinutes } from '@/lib/demo/demoClient';
import { MessageBubble, OnlineDot, TypingIndicator } from '@/components/chat/ChatVisuals';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

const OPENING_ID = 'opening';

/** Typed "Talk to Sarah" demo. Streams from the public `demo-chat` edge function. */
export function DemoChatCard() {
  const { t, language } = useDemoT();
  const { t: tCommon } = useTranslation('common');
  const [messages, setMessages] = useState<Msg[]>([{ id: OPENING_ID, role: 'assistant', content: '' }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);

  const opening = t('chat.opening');
  const starters = t('chat.starters', { returnObjects: true }) as unknown;
  const starterList = Array.isArray(starters) ? starters.filter((s): s is string => typeof s === 'string' && s !== '') : [];
  const shown = messages.map((m) => (m.id === OPENING_ID ? { ...m, content: opening } : m));

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busyRef.current) return;
    busyRef.current = true;

    const history = shown.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content: trimmed }]);
    setInput('');
    setError(null);
    setLoading(true);

    const assistantId = crypto.randomUUID();
    let started = false;
    const controller = new AbortController();
    abortRef.current = controller;
    const settle = () => {
      setLoading(false);
      busyRef.current = false;
    };

    await streamAiChat({
      functionName: 'demo-chat',
      message: trimmed,
      history,
      extraBody: { locale: language.slice(0, 2) },
      signal: controller.signal,
      onDelta: (delta) => {
        if (!started) {
          started = true;
          setLoading(false);
          setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: delta, streaming: true }]);
        } else {
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)));
        }
      },
      onDone: () => {
        settle();
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)));
      },
      onError: (_message, code, retryAfter) => {
        settle();
        if (started) setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)));
        setError(t(demoErrorKey(code), { minutes: retryMinutes(retryAfter), max: DEMO_MESSAGE_MAX_CHARS }));
      },
    });
    busyRef.current = false;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="group/card relative rounded-[27px] bg-gradient-to-br from-accent/50 via-border to-cta/50 p-px shadow-card dark:shadow-card-dark"
    >
      <div className="flex h-[520px] max-h-[calc(100svh-7rem)] min-h-[440px] flex-col overflow-hidden rounded-[26px] bg-bg-tertiary sm:h-[560px]">
        <div className="flex shrink-0 items-center gap-3 border-b border-border bg-bg-secondary px-4 py-3 sm:px-5 sm:py-3.5">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent shadow-card">
            <Sparkles size={16} strokeWidth={2.25} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
              {t('voice.sarah')}
              <OnlineDot />
            </p>
            <p className="truncate text-xs text-text-secondary">{t('chat.title')}</p>
          </div>
        </div>

        <p className="shrink-0 border-b border-border bg-bg-secondary/60 px-4 py-1.5 text-center text-[0.625rem] font-medium leading-snug text-text-secondary sm:px-5">
          {tCommon('aiDisclosure.chatNotice')}
        </p>

        <div ref={scrollRef} aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4 [scrollbar-width:thin] sm:space-y-4 sm:px-5 sm:py-5">
          {shown.map((msg) => (
            <MessageBubble key={msg.id} role={msg.role} streaming={msg.streaming}>
              {msg.content}
            </MessageBubble>
          ))}
          {loading && <TypingIndicator />}
          {error && (
            <p role="alert" className="rounded-control bg-danger/10 px-3 py-2 text-center text-xs font-medium text-danger">
              {error}
            </p>
          )}
        </div>

        {messages.length <= 1 && starterList.length > 0 && (
          <div className="shrink-0 border-t border-border">
            <div className="flex gap-2 overflow-x-auto px-3 py-3 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-5 [&::-webkit-scrollbar]:hidden">
              {starterList.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void sendMessage(p)}
                  className="focus-ring max-w-[85%] shrink-0 rounded-full border border-border bg-bg-secondary px-3.5 py-2 text-start text-xs font-medium text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary sm:max-w-full sm:shrink sm:py-1.5"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex shrink-0 items-center gap-2 border-t border-border bg-bg-secondary p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <label htmlFor="live-demo-input" className="sr-only">
            {t('chat.inputLabel')}
          </label>
          <input
            id="live-demo-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('chat.placeholder')}
            maxLength={DEMO_MESSAGE_MAX_CHARS}
            disabled={loading}
            autoComplete="off"
            enterKeyHint="send"
            className="focus-ring min-h-touch min-w-0 flex-1 rounded-full border border-border bg-bg-primary px-4 text-base text-text-primary placeholder:text-text-placeholder transition-shadow focus:shadow-glow-accent sm:text-sm"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label={t('chat.send')}
            className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-opacity disabled:opacity-40"
          >
            <Send size={16} aria-hidden="true" className="rtl:-scale-x-100" />
          </button>
        </form>
      </div>
    </motion.div>
  );
}
