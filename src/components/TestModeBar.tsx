/** Persistent reminder that some workflows are rehearsing (actions are simulated). */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export function TestModeBar() {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { count: n, error } = await supabase
        .from('compiled_workflows')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'test');
      // On failure keep the last known state: hiding the bar could suggest everything is live.
      if (!cancelled && request === latest && !error) setCount(n ?? 0);
    };
    const refresh = () => void load();
    refresh();
    window.addEventListener('focus', refresh);
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('vireek.test-mode');
    if (channel) channel.onmessage = refresh;
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      channel?.close();
    };
  }, [pathname]);

  if (count === 0) return null;

  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-warning/30 bg-warning-subtle px-4 py-2 text-sm text-warning print:hidden">
      <FlaskConical size={16} aria-hidden="true" />
      <span>{count === 1 ? '1 workflow is' : `${count} workflows are`} in test mode. Actions are simulated.</span>
      {pathname !== '/dashboard/test-mode' && (
        <Link to="/dashboard/test-mode" className="ms-auto font-medium underline">Review</Link>
      )}
    </div>
  );
}
