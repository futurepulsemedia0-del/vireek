import { BLOCK_MESSAGES, PARTNER_LABELS } from '@/lib/googleBooking';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { Chip, EditLink, Gate, Panel, rowCls } from './parts';
import type { StudioData } from './useStudioData';

export function GoogleTab({ data }: { data: StudioData }) {
  const { t } = useStudioT();
  return (
    <Panel title={t('google.title')} className="max-w-2xl">
      <Gate source={data.google}>{({ settings, preview }) => (
        <>
          <p><Chip tone={settings.feed_enabled ? 'ok' : 'off'}>{t(settings.feed_enabled ? 'google.on' : 'google.off')}</Chip></p>
          {preview.blocked && <p><Chip tone="bad">{t('google.blocked', { reason: BLOCK_MESSAGES[preview.blocked] })}</Chip></p>}
          <p className="text-sm text-text-primary">{t('google.sent', { total: preview.published_slots })}</p>
          <p className="text-xs text-text-secondary">{t('google.partner', { status: PARTNER_LABELS[settings.partner_status] })}</p>
          {preview.next_slots.length > 0 && (
            <>
              <h3 className="text-xs font-semibold text-text-secondary">{t('google.next')}</h3>
              <ul>{preview.next_slots.slice(0, 6).map((s) => <li key={s.start} dir="ltr" className={rowCls}><span>{s.local_date}</span><span>{s.local_time}</span></li>)}</ul>
            </>
          )}
        </>
      )}</Gate>
      <EditLink to="/dashboard/google-booking" />
    </Panel>
  );
}

export function LeadsTab({ data }: { data: StudioData }) {
  const { t, lang } = useStudioT();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title={t('leads.title')} className="self-start">
        <Gate source={data.widgets}>{(widgets) => {
          const quote = widgets.quote;
          if (!quote || quote.widget_type !== 'quote') return <p><Chip tone="off">{t('common.notSet')}</Chip></p>;
          const contact = { either: 'leads.contactEither', email: 'leads.contactEmail', phone: 'leads.contactPhone' }[quote.options.contact_required];
          return (
            <>
              <p><Chip tone={quote.enabled ? 'ok' : 'off'}>{t(quote.enabled ? 'common.live' : 'common.off')}</Chip></p>
              <p className="text-sm text-text-primary">{t('leads.contact', { value: t(contact) })}</p>
              <p className="text-xs text-text-secondary">{t('leads.spam')}</p>
            </>
          );
        }}</Gate>
        <EditLink to="/dashboard/settings/website-widgets" />
      </Panel>
      <Gate source={data.leads}>{(leads) => (
        <Panel title={t('leads.recent', { total: leads.total })}>
          {leads.recent.length === 0 ? <p className="text-sm text-text-secondary">{t('leads.empty')}</p> : (
            <ul>{leads.recent.map((l) => (
              <li key={l.id} className={rowCls}>
                <span className="min-w-0 truncate text-text-primary">{l.name ?? '—'} · {l.service_interested ?? '—'}</span>
                <time dateTime={l.created_at} className="text-xs text-text-secondary">{new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(l.created_at))}</time>
              </li>
            ))}</ul>
          )}
          <EditLink to="/dashboard/leads" />
        </Panel>
      )}</Gate>
    </div>
  );
}

export function TrustTab({ data }: { data: StudioData }) {
  const { t } = useStudioT();
  return (
    <Panel title={t('trust.title')} className="max-w-2xl">
      <Gate source={data.reviews}>{(r) => (
        <p><Chip tone={r.count > 0 ? 'ok' : 'off'}>{r.count > 0 ? t('rating', { average: r.average.toFixed(1), total: r.count }) : t('noReviews')}</Chip></p>
      )}</Gate>
      <Gate source={data.badge}>{(badge) => (
        <>
          <p><Chip tone={badge.settings.enabled ? 'ok' : 'off'}>{t(badge.settings.enabled ? 'common.live' : 'common.off')}</Chip></p>
          <p className="text-sm font-medium text-text-primary">{badge.settings.display_name}</p>
          {badge.settings.enabled && badge.settings.public_slug && (
            <EditLink to={`/verify/${badge.settings.public_slug}`} label={t('trust.address')} />
          )}
        </>
      )}</Gate>
      <EditLink to="/dashboard/settings/trust-badge" label={t('trust.views')} />
    </Panel>
  );
}
