// Fixed, accessible banner + ring for emergency calls, missed calls and new leads (flag: instant_alert_ring).
// Reads the single NotificationsContext subscription; never opens its own realtime channel.
// "Acknowledge" calls acknowledge_notification() (also closes any escalation_events row for it).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, PhoneMissed, UserPlus, Volume2, VolumeX } from 'lucide-react';
import { useNotifications, type NotificationRow } from '@/contexts/NotificationsContext';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useInstantAlertsT } from '@/i18n/instantAlertsNamespace';
import {
  createRinger, isRingerType, pendingAlerts, playBrowserTone, safeAppPath, shouldRing, unlockAudio, vibrateDevice,
  type Ringer, type RingerType,
} from '@/lib/alertRinger';
import { supabase } from '@/lib/supabase';

const TICK_MS = 15_000;

const ICON: Record<RingerType, typeof AlertTriangle> = { emergency_call: AlertTriangle, missed_call: PhoneMissed, new_lead: UserPlus };
const TONE: Record<RingerType, string> = {
  emergency_call: 'bg-danger text-on-danger',
  missed_call: 'bg-warning text-on-warning',
  new_lead: 'bg-cta text-on-cta',
};

export default function InstantAlertBanner() {
  const enabled = useFeatureFlag('instant_alert_ring');
  const { items, soundOn } = useNotifications();
  const { t } = useInstantAlertsT();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [silenced, setSilenced] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const ringerRef = useRef<Ringer | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const h = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(h);
  }, [enabled]);

  if (ringerRef.current === null) {
    ringerRef.current = createRinger({ playTone: playBrowserTone, vibrate: vibrateDevice, onBlockedChange: setBlocked });
  }
  const ringer = ringerRef.current;

  const pending = useMemo(
    () => (enabled ? pendingAlerts(items, now, dismissed) : []),
    [enabled, items, now, dismissed],
  );

  // Ring exactly the fresh, not-silenced alerts, and only while the person has alert sound on.
  useEffect(() => {
    if (!enabled || !soundOn) {
      ringer.stopAll();
      return;
    }
    const ringable = pending
      .filter((n) => isRingerType(n.type) && !silenced.has(n.id) && shouldRing(n, Date.now()))
      .map((n) => ({ id: n.id, type: n.type as RingerType }));
    // While an emergency is ringing, a lead or missed-call chime on top of it would only muddy the alarm.
    const emergencies = ringable.filter((n) => n.type === 'emergency_call');
    ringer.sync(emergencies.length > 0 ? emergencies : ringable);
  }, [enabled, soundOn, pending, silenced, ringer]);

  useEffect(() => () => ringer.stopAll(), [ringer]);

  // Browsers only allow sound after a user gesture; the first tap/key anywhere unlocks it and re-rings.
  useEffect(() => {
    if (!enabled || !blocked) return;
    const unlock = () => {
      if (unlockAudio()) ringer.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [enabled, blocked, ringer]);

  const acknowledge = useCallback(async (row: NotificationRow): Promise<boolean> => {
    setBusyId(row.id);
    setFailedId(null);
    const { data, error } = await supabase.rpc('acknowledge_notification', { p_notification_id: row.id });
    setBusyId(null);
    if (error || data !== true) {
      setFailedId(row.id);
      return false;
    }
    // Realtime confirms with the UPDATE; hide at once so the ring stops without waiting for the round trip.
    setDismissed((prev) => new Set(prev).add(row.id));
    return true;
  }, []);

  const open = useCallback(
    (row: NotificationRow) => {
      void acknowledge(row);
      const path = safeAppPath(row.action_url);
      if (path) navigate(path);
    },
    [acknowledge, navigate],
  );

  if (!enabled || pending.length === 0) return null;

  const top = pending[0] as NotificationRow;
  const type = top.type as RingerType;
  const Icon = ICON[type];
  const isEmergency = type === 'emergency_call';
  const busy = busyId === top.id;
  const btn = 'focus-ring min-h-touch rounded-control px-4 text-sm font-semibold';
  const btnSecondary = `${btn} border border-current`;

  return (
    <div
      className="no-print fixed inset-x-0 top-0 z-max p-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      data-testid="instant-alert-banner"
    >
      <section
        role="alert"
        aria-label={t('region')}
        className={`mx-auto flex max-w-3xl flex-col gap-3 rounded-surface p-4 shadow-elevation-4 ${TONE[type]}`}
      >
        <div className="flex items-start gap-3">
          <Icon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-start">
            <p className="text-base font-semibold">{t(`type.${type}`)}</p>
            <p className="break-words text-sm opacity-95">{top.message}</p>
          </div>
          {pending.length > 1 && (
            <span className="shrink-0 rounded-chip border border-current px-2 py-0.5 text-xs font-semibold">{t('more', { n: pending.length - 1 })}</span>
          )}
        </div>

        {blocked && soundOn && (
          <p className="flex items-center gap-2 text-sm" data-testid="instant-alert-blocked">
            <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('soundBlocked')}
          </p>
        )}
        {failedId === top.id && <p className="text-sm font-semibold">{t('ackFailed')}</p>}

        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-bg-secondary text-text-primary`} disabled={busy} onClick={() => void acknowledge(top)}>
            {busy ? t('acknowledging') : t('acknowledge')}
          </button>
          {safeAppPath(top.action_url) && (
            <button type="button" className={btnSecondary} disabled={busy} onClick={() => open(top)}>
              {t('open')}
            </button>
          )}
          {isEmergency && soundOn && !silenced.has(top.id) && (
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                ringer.silence(top.id);
                setSilenced((prev) => new Set(prev).add(top.id));
              }}
            >
              <Volume2 className="me-2 inline h-4 w-4" aria-hidden="true" />
              {t('silence')}
            </button>
          )}
          {!isEmergency && (
            <button type="button" className={btnSecondary} onClick={() => setDismissed((prev) => new Set(prev).add(top.id))}>
              {t('dismiss')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
