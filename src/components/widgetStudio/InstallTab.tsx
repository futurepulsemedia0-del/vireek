import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { getScriptOrigin } from '@/lib/appOrigin';
import { buildEmbedSnippet } from '@/lib/chatWidget';
import { buildWidgetSnippet, WIDGET_TYPES } from '@/lib/websiteWidgets';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { Chip, EditLink, Gate, Panel } from './parts';
import type { StudioData } from './useStudioData';

interface Tool { id: string; href: string; enabled: boolean | null; snippet: string; seenHost: string | null; seenAt: string | null }

export function InstallTab({ data }: { data: StudioData }) {
  const { t, lang } = useStudioT();
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
  const origin = getScriptOrigin();

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <Gate source={data.widgets}>{(widgets) => (
      <Gate source={data.chat}>{(chat) => {
        const tools: Tool[] = [
          { id: 'chat', href: '/dashboard/settings/chat-widget', enabled: chat ? chat.enabled : null,
            snippet: chat ? buildEmbedSnippet({ origin, publicKey: chat.public_key, supabaseUrl, supabaseAnonKey }) : '',
            seenHost: chat?.last_seen_host ?? null, seenAt: chat?.last_seen_at ?? null },
          ...WIDGET_TYPES.map((type): Tool => {
            const row = widgets[type];
            return { id: type, href: '/dashboard/settings/website-widgets', enabled: row ? row.enabled : null,
              snippet: row ? buildWidgetSnippet({ type, mode: row.display_mode, origin, publicKey: row.public_key, supabaseUrl, supabaseAnonKey }) : '',
              seenHost: row?.last_seen_host ?? null, seenAt: row?.last_seen_at ?? null };
          }),
        ];
        const on = (id: string) => tools.find((x) => x.id === id)?.enabled === true;
        const checking = data.widgets.loading || data.chat.loading;
        return (
          <div className="grid gap-5 lg:grid-cols-[7fr_5fr]">
            <Panel title={t('install.title')}>
              <p className="text-xs text-text-secondary">{t('install.note')}</p>
              <Button variant="secondary" size="sm" loading={checking} onClick={() => { data.widgets.reload(); data.chat.reload(); }}>{t('install.check')}</Button>
              {failed && <p role="alert" className="text-xs text-danger-text">{t('install.copyFailed')}</p>}
              <ul className="space-y-4">
                {tools.map((tool) => (
                  <li key={tool.id} className="space-y-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-text-primary">{t(`tools.${tool.id}`)}</span>
                      <Chip tone={tool.enabled ? 'ok' : 'off'}>{tool.enabled === null ? t('common.notSet') : tool.enabled ? t('common.live') : t('common.off')}</Chip>
                    </div>
                    {tool.snippet ? (
                      <>
                        <pre dir="ltr" tabIndex={0} className="focus-ring max-h-32 overflow-auto rounded-lg border border-border bg-bg-tertiary p-3 text-left font-mono text-[11px] leading-relaxed text-text-primary">{tool.snippet}</pre>
                        <p className="text-xs text-text-secondary">
                          {tool.seenAt && tool.seenHost
                            ? t('install.seen', { host: tool.seenHost, when: new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(tool.seenAt)), interpolation: { escapeValue: false } })
                            : t('install.notSeen')}
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                          <Button variant="secondary" size="xs" onClick={() => copy(tool.id, tool.snippet)}>
                            {copied === tool.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                            {copied === tool.id ? t('install.copied') : t('install.copy')}
                          </Button>
                          <EditLink to={tool.href} />
                        </div>
                      </>
                    ) : <EditLink to={tool.href} label={t('install.create')} />}
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title={t('install.preview')} className="self-start">
              <div className="overflow-hidden rounded-xl border border-border-strong">
                <div dir="ltr" className="truncate bg-bg-tertiary px-3 py-2 text-xs text-text-secondary">{tools.find((x) => x.seenHost)?.seenHost ?? 'your-website'}</div>
                <div className="flex min-h-[300px] flex-col gap-3 p-5">
                  <p className="font-display text-3xl text-text-primary">{data.reviews.data?.businessName}</p>
                  <div className="flex flex-wrap gap-2">
                    {on('booking') && <span className="rounded-lg bg-cta px-4 py-2 text-sm font-medium text-on-cta">{t('install.book')}</span>}
                    {on('quote') && <span className="rounded-lg border border-border-strong px-4 py-2 text-sm text-text-primary">{t('install.quote')}</span>}
                  </div>
                  {on('reviews') && data.reviews.data && data.reviews.data.count > 0 && (
                    <span><Chip tone="off">{t('rating', { average: data.reviews.data.average.toFixed(1), total: data.reviews.data.count })}</Chip></span>
                  )}
                  {on('chat') && chat && (
                    <div className="mt-auto flex flex-col items-end gap-2">
                      <p className="max-w-[240px] rounded-xl border border-accent-subtle-border bg-accent-subtle p-3 text-xs text-text-primary">{chat.greeting}</p>
                      <SarahOrb state="speaking" size={40} decorative />
                    </div>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        );
      }}</Gate>
    )}</Gate>
  );
}
