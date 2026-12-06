// src/pages/KioskSettingsPage.tsx
//
// /dashboard/kiosk: owner-only management of shared tablets and technician PINs.
// A pairing code is shown ONCE (only its hash is stored, 15-minute life, single use). PINs are never shown again after saving.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, KeyRound, Pencil, Plus, RefreshCw, Tablet, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SkeletonCardList, FadeIn } from '@/components/Skeleton';
import { useKioskT } from '@/i18n/kioskNamespace';
import {
  DEFAULT_IDLE_LOCK_SECONDS,
  DEFAULT_SESSION_MAX_SECONDS,
  MAX_IDLE_LOCK_SECONDS,
  MIN_IDLE_LOCK_SECONDS,
  KIOSK_PATH,
  formatPairingCode,
  pinProblem,
} from '@/lib/kiosk';
import {
  KioskError,
  clearKioskPin,
  createKioskDevice,
  listKioskDevices,
  listKioskPeople,
  reissueKioskPairing,
  revokeKioskDevice,
  setKioskPin,
  updateKioskDevice,
  validateKioskDeviceInput,
  type KioskDeviceRow,
  type KioskPersonRow,
} from '@/lib/kioskApi';

interface FormState {
  name: string;
  idle: string;
  session: string;
}

const EMPTY_FORM: FormState = { name: '', idle: String(DEFAULT_IDLE_LOCK_SECONDS), session: String(DEFAULT_SESSION_MAX_SECONDS) };
const ONLINE_WITHIN_MS = 3 * 60_000;
const errText = (e: unknown, fallback: string) => (e instanceof KioskError ? e.message : fallback);

export function KioskSettingsPage() {
  const { isOwner } = useAuth();
  const { toast } = useToast();
  const { t, language } = useKioskT();

  const [devices, setDevices] = useState<KioskDeviceRow[]>([]);
  const [people, setPeople] = useState<KioskPersonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<KioskDeviceRow | null>(null);
  const [fresh, setFresh] = useState<{ name: string; code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pinFor, setPinFor] = useState<KioskPersonRow | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState<string | undefined>();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const timeFmt = useMemo(() => new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }), [language]);
  const dateTimeFmt = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }), [language]);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [d, p] = await Promise.all([listKioskDevices(), listKioskPeople()]);
      setDevices(d);
      setPeople(p);
      setNowMs(Date.now());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOwner) {
      setLoading(false);
      return undefined;
    }
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [isOwner, load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(undefined);
    setFormOpen(true);
  };

  const openEdit = (d: KioskDeviceRow) => {
    setEditingId(d.id);
    setForm({ name: d.name, idle: String(d.idleLockSeconds), session: String(d.sessionMaxSeconds) });
    setFormError(undefined);
    setFormOpen(true);
  };

  const submit = async () => {
    const input = { name: form.name, idleLockSeconds: Number(form.idle), sessionMaxSeconds: Number(form.session) };
    const invalid = validateKioskDeviceInput(input);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setSaving(true);
    setFormError(undefined);
    try {
      if (editingId) {
        await updateKioskDevice(editingId, input);
        toast(t('settings.deviceSaved'), 'success');
      } else {
        const created = await createKioskDevice(input);
        setFresh({ name: input.name.trim(), code: created.pairingCode, expiresAt: created.expiresAt });
        setCopied(false);
      }
      setFormOpen(false);
      await load();
    } catch (e) {
      setFormError(errText(e, t('errors.generic')));
    } finally {
      setSaving(false);
    }
  };

  const newCode = async (d: KioskDeviceRow) => {
    try {
      const r = await reissueKioskPairing(d.id);
      setFresh({ name: d.name, code: r.pairingCode, expiresAt: r.expiresAt });
      setCopied(false);
      await load();
    } catch (e) {
      toast(errText(e, t('errors.generic')), 'error');
    }
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    try {
      await revokeKioskDevice(revokeTarget.id);
      toast(t('settings.deviceRemoved'), 'success');
      setRevokeTarget(null);
      await load();
    } catch (e) {
      toast(errText(e, t('errors.generic')), 'error');
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is selectable in the field */
    }
  };

  const savePin = async () => {
    if (!pinFor) return;
    const problem = pinProblem(pinValue);
    if (problem) {
      setPinError(t(`settings.pinProblem.${problem}`));
      return;
    }
    setSaving(true);
    try {
      await setKioskPin(pinFor.teamMemberId, pinValue);
      toast(t('settings.pinSaved'), 'success');
      setPinFor(null);
      setPinValue('');
      setPinError(undefined);
      await load();
    } catch (e) {
      setPinError(errText(e, t('errors.generic')));
    } finally {
      setSaving(false);
    }
  };

  const removePin = async (p: KioskPersonRow) => {
    try {
      await clearKioskPin(p.teamMemberId);
      toast(t('settings.pinRemoved'), 'success');
      await load();
    } catch (e) {
      toast(errText(e, t('errors.generic')), 'error');
    }
  };

  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : timeFmt.format(d);
  };

  if (!isOwner) {
    return (
      <DashboardLayout activeLabel="Team kiosk">
        <div className="mx-auto max-w-2xl">
          <EmptyState icon={Tablet} title={t('settings.title')} description={t('settings.ownerOnly')} />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout activeLabel="Team kiosk">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">{t('settings.title')}</h1>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">{t('settings.intro')}</p>
          </div>
          {!formOpen && (
            <Button onClick={openCreate}>
              <Plus size={16} aria-hidden="true" /> {t('settings.addTablet')}
            </Button>
          )}
        </header>

        {fresh && (
          <FadeIn>
            <section className="rounded-surface border border-success/30 bg-success-subtle p-4" aria-live="polite" aria-label={t('settings.codeTitle', { name: fresh.name })}>
              <p className="text-sm font-semibold text-text-primary">{t('settings.codeTitle', { name: fresh.name })}</p>
              <p className="mt-1 text-xs text-text-secondary">{t('settings.codeBody', { path: KIOSK_PATH })}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={formatPairingCode(fresh.code)}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={t('pair.codeLabel')}
                  className="focus-ring w-44 rounded-control border border-border bg-bg-primary px-3 py-2 text-center font-mono text-lg tracking-widest text-text-primary"
                />
                <Button variant="secondary" onClick={() => void copy(formatPairingCode(fresh.code))}>
                  {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? t('settings.copied') : t('settings.copy')}
                </Button>
                <Button variant="ghost" onClick={() => setFresh(null)}>
                  {t('settings.close')}
                </Button>
              </div>
              {fresh.expiresAt ? <p className="mt-2 text-xs text-text-secondary">{t('settings.codeExpires', { time: fmtTime(fresh.expiresAt) })}</p> : null}
            </section>
          </FadeIn>
        )}

        {formOpen && (
          <section className="rounded-surface border border-border bg-bg-secondary p-5" aria-label={t('settings.addTablet')}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label={t('settings.name')} value={form.name} maxLength={60} placeholder={t('settings.namePlaceholder')} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <Input label={t('settings.idleLock')} type="number" inputMode="numeric" min={MIN_IDLE_LOCK_SECONDS} max={MAX_IDLE_LOCK_SECONDS} value={form.idle} onChange={(e) => setForm({ ...form, idle: e.target.value })} />
              <Input label={t('settings.sessionMax')} type="number" inputMode="numeric" min={60} max={1800} value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })} />
            </div>
            {formError ? <p role="alert" className="mt-3 text-sm text-danger">{formError}</p> : null}
            <div className="mt-4 flex gap-2">
              <Button onClick={() => void submit()} loading={saving}>{editingId ? t('settings.save') : t('settings.create')}</Button>
              <Button variant="ghost" onClick={() => setFormOpen(false)}>{t('settings.cancel')}</Button>
            </div>
          </section>
        )}

        <section aria-labelledby="kiosk-tablets">
          <h2 id="kiosk-tablets" className="mb-3 text-lg font-semibold text-text-primary">{t('settings.tablets')}</h2>
          {loading ? (
            <SkeletonCardList count={2} />
          ) : loadError ? (
            <p role="alert" className="text-sm text-danger">{t('settings.loadError')}</p>
          ) : devices.length === 0 ? (
            <EmptyState icon={Tablet} title={t('settings.noTablets')} description={t('settings.intro')} />
          ) : (
            <ul className="space-y-3">
              {devices.map((d) => {
                const seen = d.lastSeenAt ? new Date(d.lastSeenAt).getTime() : null;
                const online = seen !== null && nowMs - seen < ONLINE_WITHIN_MS;
                const locked = d.lockedUntil && new Date(d.lockedUntil).getTime() > nowMs;
                return (
                  <li key={d.id} className="rounded-surface border border-border bg-bg-secondary p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-2 font-medium text-text-primary">
                          <Tablet size={16} aria-hidden="true" /> {d.name}
                          <span className={`rounded-full px-2 py-0.5 text-xs ${d.pairedAt ? 'bg-success-subtle text-text-primary' : 'bg-warning-subtle text-text-primary'}`}>
                            {d.pairedAt ? t('settings.paired') : t('settings.waiting')}
                          </span>
                          {online ? <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" /> : null}
                        </p>
                        <p className="mt-1 text-xs text-text-secondary">
                          {d.lastSeenAt ? t('settings.lastSeen', { when: dateTimeFmt.format(new Date(d.lastSeenAt)) }) : t('settings.neverSeen')} · {t('settings.idleLock')}: {d.idleLockSeconds}
                        </p>
                        {locked ? <p className="mt-1 text-xs text-danger">{t('settings.locked')}</p> : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" size="sm" onClick={() => openEdit(d)}><Pencil size={14} aria-hidden="true" /> {t('settings.edit')}</Button>
                        <Button variant="secondary" size="sm" onClick={() => void newCode(d)}><RefreshCw size={14} aria-hidden="true" /> {t('settings.newCode')}</Button>
                        <Button variant="danger" size="sm" onClick={() => setRevokeTarget(d)}><Trash2 size={14} aria-hidden="true" /> {t('settings.revoke')}</Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="kiosk-people">
          <h2 id="kiosk-people" className="text-lg font-semibold text-text-primary">{t('settings.people')}</h2>
          <p className="mb-3 text-sm text-text-secondary">{t('settings.peopleHint')}</p>
          {loading ? null : people.length === 0 ? (
            <p className="text-sm text-text-secondary">{t('settings.noPeople')}</p>
          ) : (
            <ul className="divide-y divide-border rounded-surface border border-border bg-bg-secondary">
              {people.map((p) => {
                const pinLocked = p.lockedUntil && new Date(p.lockedUntil).getTime() > nowMs;
                return (
                  <li key={p.teamMemberId} className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-text-primary">{p.name}</p>
                        <p className="text-xs text-text-secondary">
                          {!p.hasEmployee ? t('settings.noEmployee') : pinLocked ? t('settings.pinLocked') : p.hasPin ? t('settings.hasPin') : t('settings.noPin')}
                        </p>
                      </div>
                      {p.hasEmployee ? (
                        <div className="flex gap-2">
                          <Button variant="secondary" size="sm" onClick={() => { setPinFor(p); setPinValue(''); setPinError(undefined); }}>
                            <KeyRound size={14} aria-hidden="true" /> {p.hasPin ? t('settings.changePin') : t('settings.setPin')}
                          </Button>
                          {p.hasPin ? <Button variant="ghost" size="sm" onClick={() => void removePin(p)}>{t('settings.removePin')}</Button> : null}
                        </div>
                      ) : null}
                    </div>
                    {pinFor?.teamMemberId === p.teamMemberId ? (
                      <div className="mt-3 max-w-xs">
                        <Input
                          label={t('settings.pinLabel', { name: p.name })}
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={8}
                          value={pinValue}
                          error={pinError}
                          helperText={t('settings.pinHelp')}
                          onChange={(e) => { setPinValue(e.target.value.replace(/\D/g, '').slice(0, 8)); setPinError(undefined); }}
                        />
                        <div className="mt-3 flex gap-2">
                          <Button onClick={() => void savePin()} loading={saving}>{t('settings.save')}</Button>
                          <Button variant="ghost" onClick={() => { setPinFor(null); setPinValue(''); setPinError(undefined); }}>{t('settings.cancel')}</Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={revokeTarget !== null}
        title={t('settings.revokeTitle', { name: revokeTarget?.name ?? '' })}
        description={t('settings.revokeBody')}
        confirmLabel={t('settings.revokeConfirm')}
        onConfirm={confirmRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </DashboardLayout>
  );
}
