/** Revenue protection & cash war room — /dashboard/revenue-protection */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { useTheme } from '@/contexts/ThemeContext';
import { fetchCases, runScan, startRecovery } from '@/lib/revenueProtection';
import { EMPTY_DATA, loadWarRoom, type WarRoomData } from '@/lib/warRoom/data';
import { mountWarRoom } from '@/lib/warRoom/engine';
import { closePriceTest } from '@/lib/warRoom/priceTests';
import { PriceTestForm } from '@/components/PriceTestForm';

const ACTION_ROUTES: Record<string, string> = {
  calls: '/dashboard/calls',
  quotes: '/dashboard/quotes',
  invoices: '/dashboard/receivables',
  underpriced: '/dashboard/underpriced-jobs',
  unbilled: '/dashboard/invoicing',
};

export function RevenueProtectionPage() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { toggleTheme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<WarRoomData>(EMPTY_DATA);
  const [status, setStatus] = useState<'ok' | 'loading' | 'error' | 'offline' | 'stale' | 'timeout'>('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      await runScan(false).catch(() => undefined); // stale cases are still worth showing
      let timer: number | undefined;
      const limit = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('timeout')), 10_000);
      });
      try {
        setData(await Promise.race([loadWarRoom(), limit]));
      } finally {
        window.clearTimeout(timer);
      }
      setStatus('ok');
    } catch (error) {
      const timedOut = error instanceof Error && error.message === 'timeout';
      setStatus(!navigator.onLine ? 'offline' : timedOut ? 'timeout' : 'error');
    }
  }, []);

  useEffect(() => void load(), [load]);

  // Data older than 15 minutes is flagged as stale.
  useEffect(() => {
    if (status !== 'ok') return;
    const timer = window.setTimeout(() => setStatus('stale'), 15 * 60_000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // A fresh child per render, so old event listeners are dropped with it.
    const node = document.createElement('div');
    el.replaceChildren(node);
    const syncTheme = () => {
      node.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    };
    syncTheme();
    const watcher = new MutationObserver(syncTheme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    mountWarRoom(node.attachShadow({ mode: 'open' }), data, {
      status,
      lang: i18n.language?.startsWith('fa') ? 'fa' : 'en',
      onTest: (id, result) => void closePriceTest(id, result).then(load, () => setStatus('error')),
      onAction: async (id) => {
        const type = id === 'quotes' ? 'quote_not_followed_up' : id === 'unbilled' ? 'unbilled_job' : null;
        if (type) {
          try {
            const { active } = await fetchCases();
            const open = active.filter((c) => c.leak_type === type && c.stage === 'explained');
            const done = await Promise.all(
              open.map((c) => startRecovery(c.id, 'other', 'Started from Revenue Protection')),
            );
            if (done.includes(false)) return setStatus('error');
          } catch {
            return setStatus('error');
          }
        }
        navigate(ACTION_ROUTES[id]);
      },
      onLang: (lang) => void i18n.changeLanguage(lang),
      onTheme: toggleTheme,
      onRetry: () => void load(),
    });
    return () => watcher.disconnect();
  }, [data, status, i18n, i18n.language, navigate, toggleTheme, load]);

  return (
    <DashboardLayout activeLabel="Revenue Protection">
      <div ref={host} />
      <PriceTestForm fa={document.documentElement.dir === 'rtl'} onCreated={load} />
    </DashboardLayout>
  );
}
