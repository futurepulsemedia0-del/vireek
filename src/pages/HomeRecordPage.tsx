/** Home record, health and 10-year plan — /dashboard/home-record */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { EMPTY_DATA, loadHomeRecord, type HomeRecordData } from '@/lib/homeRecord/data';
import { mountHomeRecord } from '@/lib/homeRecord/engine';

const FONTS = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Newsreader:wght@500&family=Vazirmatn:wght@400;500;600&display=swap';

export function HomeRecordPage() {
  const { i18n } = useTranslation();
  const { setThemePreference } = useTheme();
  const { teamMember } = useAuth();
  const host = useRef<HTMLDivElement>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [data, setData] = useState<HomeRecordData>(EMPTY_DATA);
  const [status, setStatus] = useState<'ok' | 'loading' | 'error' | 'offline'>('loading');
  const fa = Boolean(i18n.language?.startsWith('fa'));
  const role = String(teamMember?.role ?? '') === 'technician' ? 'technician' : 'owner';

  const load = useCallback(async () => {
    try {
      setData(await loadHomeRecord(customerId, fa));
      setStatus('ok');
    } catch {
      setStatus(navigator.onLine ? 'error' : 'offline');
    }
  }, [customerId, fa]);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONTS }));
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const node = document.createElement('div');
    el.replaceChildren(node);
    const syncTheme = () => {
      node.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    };
    syncTheme();
    const watcher = new MutationObserver(syncTheme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const abort = new AbortController();
    mountHomeRecord(node.attachShadow({ mode: 'open' }), data, {
      status,
      lang: fa ? 'fa' : 'en',
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      role,
      signal: abort.signal,
      onOpen: setCustomerId,
      onLang: (lang) => void i18n.changeLanguage(lang),
      onTheme: (theme) => setThemePreference(theme === 'auto' ? 'system' : theme),
      onRetry: () => void load(),
    });
    return () => {
      abort.abort();
      watcher.disconnect();
    };
  }, [data, status, fa, role, i18n, setThemePreference, load]);

  return (
    <DashboardLayout activeLabel="Home Record">
      <div ref={host} />
    </DashboardLayout>
  );
}
