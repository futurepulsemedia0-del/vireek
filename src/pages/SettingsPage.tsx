import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings as SettingsIcon, ShieldAlert, ChevronRight, PhoneCall, Gauge, Lightbulb, Wrench, UserPlus, PhoneMissed, Bell, BellOff, Mail, AtSign } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { RegionalSettingsCard } from '@/components/settings/RegionalSettingsCard';
import { supabase } from '@/lib/supabase';
import { getPushState, subscribeToPush, unsubscribeFromPush, isPushSupported, type PushSupportState } from '@/lib/push';
import { DailyBriefingSettings } from '@/components/settings/DailyBriefingSettings';
import { CallSummaryEmailSettings } from '@/components/settings/CallSummaryEmailSettings';
import { SettingsJumpNav } from '@/components/settings/SettingsJumpNav';

interface ToggleRowProps {
  icon: typeof PhoneCall;
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}

function ToggleRow({ icon: Icon, label, description, checked, onChange, disabled }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
          <Icon size={16} />
        </span>
        <div>
          <p className="text-sm font-medium text-text-primary">{label}</p>
          <p className="mt-0.5 text-xs text-text-secondary">{description}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
          checked ? 'bg-accent' : 'bg-bg-tertiary'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-bg-secondary shadow-sm transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
function PushNotificationsCard() {
  const { toast } = useToast();
  const [state, setState] = useState<PushSupportState>('not-subscribed');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!isPushSupported()) {
      setState('unsupported');
      setLoading(false);
      return;
    }
    getPushState().then((s) => {
      if (!cancelled) {
        setState(s);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async (enable: boolean) => {
    setBusy(true);
    const result = enable ? await subscribeToPush() : await unsubscribeFromPush();
    if (result.success) {
      setState(enable ? 'subscribed' : 'not-subscribed');
      toast(enable ? 'Push notifications enabled on this device.' : 'Push notifications disabled on this device.', 'success');
    } else {
      toast(result.error || 'Something went wrong. Please try again.', 'error');
      if (enable) setState(await getPushState());
    }
    setBusy(false);
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-bg-secondary p-6">
      <h2 className="text-base font-semibold text-text-primary">Push notifications</h2>
      <p className="mt-1 text-sm text-text-secondary">
        Get a real notification on this device the moment a new lead or missed call comes in —
        even with the dashboard closed. No app install required.
      </p>

      <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-bg-primary px-4 py-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            {state === 'subscribed' ? <Bell size={16} /> : <BellOff size={16} />}
          </span>
          <div>
            <p className="text-sm font-medium text-text-primary">
              {state === 'unsupported' && 'Not supported in this browser'}
              {state === 'denied' && 'Blocked in browser settings'}
              {(state === 'not-subscribed' || loading) && 'Enable on this device'}
              {state === 'subscribed' && 'Enabled on this device'}
            </p>
            <p className="mt-0.5 text-xs text-text-secondary">
              {state === 'denied'
                ? 'You previously blocked notifications for this site — allow them in your browser settings to turn this back on.'
                : 'Applies only to the device and browser you enable it on.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={state === 'subscribed'}
          disabled={loading || busy || state === 'unsupported' || state === 'denied'}
          onClick={() => handleToggle(state !== 'subscribed')}
          className={`focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
            state === 'subscribed' ? 'bg-accent' : 'bg-bg-tertiary'
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-bg-secondary shadow-sm transition-transform ${
              state === 'subscribed' ? 'translate-x-[22px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
export function SettingsPage() {
  const { profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [saving, setSaving] = useState<string | null>(null);

  const prefs = {
    notify_emergency_call: profile?.notify_emergency_call ?? true,
    notify_usage_alert: profile?.notify_usage_alert ?? true,
    notify_ai_insight: profile?.notify_ai_insight ?? true,
    notify_job_update: profile?.notify_job_update ?? true,
    notify_warranty_alert: profile?.notify_warranty_alert ?? true,
    notify_new_lead: profile?.notify_new_lead ?? true,
    notify_missed_call: profile?.notify_missed_call ?? true,
    notify_comment_mention: profile?.notify_comment_mention ?? true,
    notify_comment_email: profile?.notify_comment_email ?? true,
  };

  const updatePref = async (key: keyof typeof prefs, value: boolean) => {
    if (!profile) return;
    setSaving(key);
    const { error } = await supabase
      .from('profiles')
      .update({ [key]: value })
      .eq('id', profile.id);

    if (error) {
      toast('Could not save that preference. Please try again.', 'error');
    } else {
      await refreshProfile();
    }

    setSaving(null);
  };

  return (
    <DashboardLayout activeLabel="Settings">
      <Link to="/dashboard/settings" className="focus-ring mb-4 inline-flex items-center gap-1 rounded text-sm font-medium text-text-secondary hover:text-text-primary">
        <ChevronRight size={14} className="rotate-180" aria-hidden="true" />
        All settings
      </Link>
      <SettingsJumpNav />
      <div id="settings-notifications" className="scroll-mt-16" />
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center text-text-muted">
          <SettingsIcon size={24} />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary md:text-2xl">My account settings</h1>
          <p className="mt-1 text-sm text-text-secondary">Notification preferences and account security.</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-bg-secondary p-6">
        <h2 className="text-base font-semibold text-text-primary">Notification preferences</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Choose which events create a notification. Turning one off stops it from being created at all — not
          just from being shown.
        </p>
        <div className="mt-2 divide-y divide-border/60">
          <ToggleRow
            icon={UserPlus}
            label="New leads"
            description="Notify me the moment a new lead comes in."
            checked={prefs.notify_new_lead}
            disabled={saving === 'notify_new_lead'}
            onChange={(v) => updatePref('notify_new_lead', v)}
          />
          <ToggleRow
            icon={PhoneMissed}
            label="Missed calls"
            description="Notify me when a call to my business goes unanswered."
            checked={prefs.notify_missed_call}
            disabled={saving === 'notify_missed_call'}
            onChange={(v) => updatePref('notify_missed_call', v)}
          />
          <ToggleRow
            icon={AtSign}
            label="Comments & mentions"
            description="Notify me (bell and push) when someone mentions me or replies in my thread."
            checked={prefs.notify_comment_mention}
            disabled={saving === 'notify_comment_mention'}
            onChange={(v) => updatePref('notify_comment_mention', v)}
          />
          <ToggleRow
            icon={Mail}
            label="Comment emails"
            description="Also email me about mentions and thread replies."
            checked={prefs.notify_comment_email}
            disabled={saving === 'notify_comment_email'}
            onChange={(v) => updatePref('notify_comment_email', v)}
          />
          <ToggleRow
            icon={PhoneCall}
            label="Emergency calls"
            description="Notify me when a new emergency call comes in."
            checked={prefs.notify_emergency_call}
            disabled={saving === 'notify_emergency_call'}
            onChange={(v) => updatePref('notify_emergency_call', v)}
          />
          <ToggleRow
            icon={Gauge}
            label="Usage alerts"
            description="Notify me when I'm approaching my monthly minutes limit."
            checked={prefs.notify_usage_alert}
            disabled={saving === 'notify_usage_alert'}
            onChange={(v) => updatePref('notify_usage_alert', v)}
          />
          <ToggleRow
            icon={Lightbulb}
            label="AI insights"
            description="Notify me when Vireek spots a new pattern or suggestion."
            checked={prefs.notify_ai_insight}
            disabled={saving === 'notify_ai_insight'}
            onChange={(v) => updatePref('notify_ai_insight', v)}
          />
          <ToggleRow
            icon={Wrench}
            label="Job updates"
            description="Notify me when a job is cancelled or is stuck past its scheduled time."
            checked={prefs.notify_job_update}
            disabled={saving === 'notify_job_update'}
            onChange={(v) => updatePref('notify_job_update', v)}
          />
          <ToggleRow
            icon={ShieldAlert}
            label="Warranty alerts"
            description="Notify me when a customer's equipment warranty is expiring soon or has lapsed."
            checked={prefs.notify_warranty_alert}
            disabled={saving === 'notify_warranty_alert'}
            onChange={(v) => updatePref('notify_warranty_alert', v)}
          />
        </div>
      </div>
      <div id="settings-regional" className="scroll-mt-16">
        <RegionalSettingsCard />
      </div>
      <div id="settings-push" className="scroll-mt-16">
        <PushNotificationsCard />
      </div>
      <div id="settings-briefing" className="scroll-mt-16">
        <DailyBriefingSettings />
      </div>
      <div id="settings-summaries" className="scroll-mt-16">
        <CallSummaryEmailSettings />
      </div>
    </DashboardLayout>
  );
}
