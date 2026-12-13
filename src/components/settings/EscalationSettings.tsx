import { useEffect, useState } from 'react';
import { PhoneForwarded, Users, Zap } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { useWarmTransferT } from '@/i18n/warmTransferNamespace';
import { normalizeE164 } from '@/lib/dynamicNumbers';

/**
 * Dashboard settings card for "Escalation to a live human during a call"
 * (barge-in / warm transfer). Drop this into BusinessProfilePage.tsx (or
 * wherever call-handling settings live) — it manages its own state and
 * persists to the `escalation_enabled` / `escalation_phone` / `escalation_mode`
 * columns on `profiles` (see the migration that adds them).
 *
 * The saved number is used by the voice webhook (`_shared/on-call-transfer`): for emergency calls and for callers
 * who ask for a person it is tried after the on-call rotation and the Business Profile rules, before the forwarding
 * number. Only `warm_transfer` mode produces a transfer; `barge_in` does not. The number is stored as E.164.
 * See docs/WARM_TRANSFER_ON_CALL.md.
 */
export function EscalationSettings() {
  const { profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const { t } = useWarmTransferT();

  const [enabled, setEnabled] = useState(false);
  const [phone, setPhone] = useState('');
  const [mode, setMode] = useState<'warm_transfer' | 'barge_in'>('warm_transfer');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setEnabled(profile.escalation_enabled ?? false);
    setPhone(profile.escalation_phone ?? '');
    setMode(profile.escalation_mode ?? 'warm_transfer');
    setDirty(false);
  }, [profile]);

  const markDirty = () => setDirty(true);

  const handleSave = async () => {
    if (!profile) return;
    const e164 = phone.trim() ? normalizeE164(phone) : null;
    if ((enabled || phone.trim()) && !e164) {
      toast(t('settings.toastPhoneInvalid'), 'error');
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        escalation_enabled: enabled,
        escalation_phone: e164,
        escalation_mode: mode,
      })
      .eq('id', profile.id);

    if (error) {
      toast(t('settings.toastSaveError'), 'error');
    } else {
      toast(t('settings.toastSaved'), 'success');
      setPhone(e164 ?? '');
      setDirty(false);
      await refreshProfile();
    }
    setSaving(false);
  };

  return (
    <div className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
          <PhoneForwarded size={16} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-text-primary">{t('settings.title')}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t('settings.intro')}
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-4 border-t border-border/60 py-4">
        <div>
          <p className="text-sm font-medium text-text-primary">{t('settings.enableLabel')}</p>
          <p className="mt-0.5 text-xs text-text-secondary">{t('settings.enableHint')}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled((v) => !v);
            markDirty();
          }}
          className={`focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors ${
            enabled ? 'bg-accent' : 'bg-bg-tertiary'
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-bg-secondary shadow-sm transition-transform ${
              enabled ? 'translate-x-[22px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="space-y-5 border-t border-border/60 pt-5">
          <div>
            <label htmlFor="escalation-phone" className="text-sm font-medium text-text-primary">
              {t('settings.phoneLabel')}
            </label>
            <p className="mt-0.5 text-xs text-text-secondary">
              {t('settings.phoneHint')}
            </p>
            <input
              id="escalation-phone"
              type="tel"
              inputMode="tel"
              placeholder={t('settings.phonePlaceholder')}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                markDirty();
              }}
              className="focus-ring mt-2 w-full rounded-xl border border-border bg-bg-primary px-4 py-2.5 text-sm text-text-primary placeholder:text-text-placeholder"
            />
          </div>

          <div>
            <p className="text-sm font-medium text-text-primary">{t('settings.modeHeading')}</p>
            <div
              role="group"
              aria-label={t('settings.modeGroup')}
              className="mt-2 inline-flex w-full items-center gap-1 rounded-full border border-border bg-bg-primary p-1"
            >
              <button
                type="button"
                aria-pressed={mode === 'warm_transfer'}
                onClick={() => {
                  setMode('warm_transfer');
                  markDirty();
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                  mode === 'warm_transfer'
                    ? 'bg-accent text-on-accent shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <PhoneForwarded size={14} />
                {t('settings.modeWarm')}
              </button>
              <button
                type="button"
                aria-pressed={mode === 'barge_in'}
                onClick={() => {
                  setMode('barge_in');
                  markDirty();
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                  mode === 'barge_in'
                    ? 'bg-accent text-on-accent shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Users size={14} />
                {t('settings.modeBarge')}
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              {mode === 'warm_transfer' ? (
                <>
                  <strong className="text-text-primary">{t('settings.warmLead')}</strong> {t('settings.warmBody')}
                  <span className="mt-1 block">{t('settings.warmPlanNote')}</span>
                </>
              ) : (
                <>
                  <strong className="text-text-primary">{t('settings.bargeLead')}</strong> {t('settings.bargeBody')}
                </>
              )}
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-border bg-bg-tertiary px-4 py-3 text-xs text-text-secondary">
            <Zap size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>
              {t('settings.triggers')}
            </span>
          </div>
        </div>
      )}

      <div className="mt-5 flex justify-end border-t border-border/60 pt-5">
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="focus-ring rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-opacity disabled:opacity-40"
        >
          {saving ? t('settings.saving') : t('settings.save')}
        </button>
      </div>
    </div>
  );
}
