/** Owner-only SMS test window: customer texts are captured here instead of being sent. */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';

type Message = { id: string; to_number: string; body: string; created_at: string };

export function SmsTestInbox() {
  const { toast } = useToast();
  const [until, setUntil] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [w, m] = await Promise.all([
      supabase.from('sms_test_windows').select('expires_at').maybeSingle(),
      supabase.from('sms_test_outbox').select('id, to_number, body, created_at').order('created_at', { ascending: false }).limit(50),
    ]);
    setFailed(Boolean(w.error || m.error));
    if (w.error || m.error) return;
    const expires = (w.data as { expires_at: string } | null)?.expires_at;
    setUntil(expires && Date.parse(expires) > Date.now() ? expires : null);
    setMessages((m.data as Message[] | null) ?? []);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const toggle = async (on: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('set_sms_test_window', { p_on: on });
    if (error) toast(error.message.includes('OWNER_ONLY') ? 'Only the account owner can change this.' : 'Could not change SMS test mode.', 'error');
    setConfirming(false);
    await load();
    setBusy(false);
  };

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-4" aria-labelledby="sms-test">
      <h2 id="sms-test" className="font-semibold text-text-primary">SMS test inbox</h2>
      {failed && <p role="alert" className="mt-2 text-sm text-danger">SMS test status is unknown. Refresh before sending anything.</p>}
      {until ? (
        <p role="status" className="mt-2 rounded-lg bg-warning-subtle p-2 text-sm text-warning">
          On until {new Date(until).toLocaleTimeString()}. Customer texts are captured and NOT delivered.
        </p>
      ) : (
        <p className="mt-2 text-sm text-text-secondary">Capture customer texts for one hour instead of sending them.</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {until ? (
          <Button size="sm" disabled={busy} onClick={() => void toggle(false)}>Turn off</Button>
        ) : confirming ? (
          <>
            <span className="text-sm text-text-primary">Real customers will not receive texts, including urgent ones. Continue?</span>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void toggle(true)}>Yes, capture</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setConfirming(true)}>Turn on</Button>
        )}
      </div>
      <ul className="mt-2 divide-y divide-border">
        {messages.map((m) => (
          <li key={m.id} className="py-2 text-sm">
            <p className="text-text-secondary"><bdi>{m.to_number}</bdi> · {new Date(m.created_at).toLocaleString()}</p>
            <p dir="auto" className="break-words text-text-primary">{m.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
