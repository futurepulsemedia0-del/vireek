/**
 * Missed-Call Text-Back settings — shown on /dashboard/workflows (My Workflows tab).
 *
 * Reads/writes through src/lib/textBackSettings.ts (audited RPC). The live preview uses the same composer the
 * executor uses (supabase/functions/_shared/textback/policy.ts), so what the owner sees is what the caller gets.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, MessageSquareReply } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/contexts/ToastContext';
import { useTextBackT } from '@/i18n/textBackNamespace';
import {
  TEXT_BACK_DEFAULTS,
  TEXT_BACK_LIMITS,
  TEXT_BACK_LOCALES,
  fetchTextBackSettings,
  fetchTextBackStats,
  saveTextBackSettings,
  validateTextBackSettings,
  type TextBackFieldError,
  type TextBackLocale,
  type TextBackSettings,
} from '@/lib/textBackSettings';
import { composeTextBackBody } from '../../supabase/functions/_shared/textback/policy';

const LANGUAGE_NAMES: Record<TextBackLocale, string> = {
  en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', ar: 'العربية', fa: 'فارسی', hi: 'हिन्दी', ja: '日本語', zh: '中文',
};
const STAT_ORDER = ['sent', 'deferred', 'suppressed', 'failed', 'ambiguous', 'claimed'] as const;
const PREVIEW_LINK = 'https://example.com/book/your-business?src=text_back&rl=0123456789abcdef0123';

export function TextBackSettingsCard() {
  const { t } = useTextBackT();
  const { toast } = useToast();
  const [settings, setSettings] = useState<TextBackSettings>(TEXT_BACK_DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<TextBackFieldError[]>([]);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setSettings(await fetchTextBackSettings());
      setLoaded(true);
    } catch {
      setLoadFailed(true);
    }
    try {
      setStats(await fetchTextBackStats(30));
    } catch {
      setStats({});
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const patch = (p: Partial<TextBackSettings>) => setSettings((s) => ({ ...s, ...p }));

  const preview = useMemo(
    () => composeTextBackBody({ settings, stepBody: null, vars: { business_name: 'Acme Plumbing' }, bookingLink: PREVIEW_LINK }),
    [settings],
  );

  async function onSave() {
    const found = validateTextBackSettings(settings);
    setErrors(found);
    if (found.length > 0) return;
    setSaving(true);
    try {
      setSettings(await saveTextBackSettings(settings));
      toast(t('saved'), 'success');
    } catch {
      toast(t('saveError'), 'error');
    } finally {
      setSaving(false);
    }
  }

  const has = (k: TextBackFieldError) => errors.includes(k);
  const cooldown = TEXT_BACK_LIMITS.cooldownMinutes;
  const maxAge = TEXT_BACK_LIMITS.maxAgeMinutes;
  const bodyText = settings.body ?? '';
  const statEntries = STAT_ORDER.filter((k) => (stats[k] ?? 0) > 0);

  return (
    <Card padding="md" interactive={false} role="region" className="mb-6" aria-labelledby="text-back-title">
      <h2 id="text-back-title" className="flex items-center gap-2 text-lg font-semibold text-text-primary">
        <MessageSquareReply size={20} aria-hidden="true" /> {t('title')}
      </h2>
      <p className="mt-1 text-sm text-text-secondary">{t('subtitle')}</p>

      {!loaded && !loadFailed && (
        <p className="mt-4 flex items-center gap-2 text-sm text-text-secondary" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> {t('loading')}
        </p>
      )}
      {loadFailed && (
        <p className="mt-4 text-sm text-danger" role="alert">
          {t('loadError')}{' '}
          <Button variant="link" onClick={() => void load()}>{t('retry')}</Button>
        </p>
      )}

      {loaded && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <Checkbox label={t('enabled.label')} helperText={t('enabled.help')} checked={settings.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                type="number" inputMode="numeric" min={cooldown.min} max={cooldown.max}
                label={t('cooldown.label')}
                value={settings.cooldownMinutes}
                onChange={(e) => patch({ cooldownMinutes: Number(e.target.value) })}
                error={has('cooldown') ? t('errors.cooldown', cooldown) : undefined}
                helperText={t('cooldown.help', cooldown)}
              />
              <Input
                type="number" inputMode="numeric" min={maxAge.min} max={maxAge.max}
                label={t('maxAge.label')}
                value={settings.maxAgeMinutes}
                onChange={(e) => patch({ maxAgeMinutes: Number(e.target.value) })}
                error={has('maxAge') ? t('errors.maxAge', maxAge) : undefined}
                helperText={t('maxAge.help', maxAge)}
              />
            </div>
            <Checkbox label={t('voicemail.label')} checked={settings.includeVoicemail} onChange={(e) => patch({ includeVoicemail: e.target.checked })} />
            <Checkbox label={t('bookingLink.label')} checked={settings.includeBookingLink} onChange={(e) => patch({ includeBookingLink: e.target.checked })} />
            <Checkbox label={t('optOut.label')} helperText={t('optOut.help')} checked={settings.appendOptOut} onChange={(e) => patch({ appendOptOut: e.target.checked })} />
            <Checkbox label={t('callback.label')} helperText={t('callback.help')} checked={settings.callbackEnabled} onChange={(e) => patch({ callbackEnabled: e.target.checked })} />
          </div>

          <div className="space-y-4">
            <Select label={t('language.label')} helperText={t('language.help')} value={settings.locale} onChange={(e) => patch({ locale: e.target.value as TextBackLocale })}>
              {TEXT_BACK_LOCALES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
            </Select>
            <Textarea
              rows={3}
              maxLength={TEXT_BACK_LIMITS.bodyMaxChars}
              label={t('body.label')}
              value={bodyText}
              placeholder={t('body.placeholder')}
              onChange={(e) => patch({ body: e.target.value.length > 0 ? e.target.value : null })}
              error={has('body') ? t('errors.body', { max: TEXT_BACK_LIMITS.bodyMaxChars }) : undefined}
              helperText={`${t('body.help')} (${t('body.count', { count: bodyText.length, max: TEXT_BACK_LIMITS.bodyMaxChars })})`}
            />
            <div className="rounded-inset border border-border bg-bg-primary p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">{t('preview.title')}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-text-primary" dir="auto" data-testid="text-back-preview">{preview}</p>
              <p className="mt-2 text-xs text-text-secondary">{t('preview.note')}</p>
            </div>
          </div>
        </div>
      )}

      {loaded && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-text-secondary" aria-live="polite">
            <span className="font-medium text-text-primary">{t('stats.title', { days: 30 })}: </span>
            {statEntries.length === 0 ? t('stats.empty') : statEntries.map((k) => `${t(`stats.${k}`)} ${stats[k]}`).join(' · ')}
          </div>
          <Button onClick={() => void onSave()} loading={saving} loadingLabel={t('saving')}>{t('save')}</Button>
        </div>
      )}
    </Card>
  );
}

export default TextBackSettingsCard;
