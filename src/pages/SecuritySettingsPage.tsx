import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, LogOut, ScrollText, CircleCheck as CheckCircle2, Trash2, Laptop, Globe2, Download, UserX } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { BackButton } from '@/components/ui/BackButton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useAuth } from '@/contexts/AuthContext';
import { DataSaverCard } from '@/components/native/DataSaverCard';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { listTrustedDevices, revokeTrustedDevice, TrustedDeviceRow } from '@/lib/deviceTrust';
import { listOwnSessions, revokeOwnSession, getCurrentSessionId, describeUserAgent, OwnSessionRow } from '@/lib/sessions';
import { buildMyDataExport, downloadDataExport, deleteMyAccount } from '@/lib/accountData';
import { RecoveryCodesPanel } from '@/components/security/RecoveryCodesPanel';
import { EnterpriseDataExportPanel } from '@/components/settings/EnterpriseDataExportPanel';
import { AppLockCard } from '@/components/native/AppLockCard';
import { HapticsCard } from '@/components/native/HapticsCard';
import { PasskeysCard } from '@/components/settings/PasskeysCard';

interface AuditLogRow {
  id: string;
  actor_email: string | null;
  action: string;
  target_table: string | null;
  target_id: string | null;
  created_at: string;
}

interface MfaFactor {
  id: string;
  status: string;
  factor_type: string;
}

function ActionLabel(action: string): string {
  return action
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function AuditLogSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="h-4 w-full animate-pulse rounded bg-bg-tertiary" />
      ))}
    </div>
  );
}

/**
 * Step 15 — account-owner-only security settings: real TOTP 2FA via
 * Supabase Auth's MFA API (no custom crypto, no fragile homegrown
 * implementation — this is exactly what the prompt asked for if native MFA
 * support exists, which it does as of supabase-js v2), a real
 * "sign out everywhere else" action, and a read-only view of the audit log.
 *
 * NOTE on "active sessions": supabase-js still doesn't expose a client-side
 * API to list or revoke a user's *auth sessions* individually (that needs
 * the Auth Admin API with a service-role key, which must never run in the
 * browser) — so "sign out everywhere else" below remains the only lever
 * over sessions themselves.
 *
 * "Trusted devices" further down is a separate, self-built mechanism (the
 * `trusted_devices` table + the `trusted-device` edge function): it doesn't
 * list Supabase sessions, it lists which browsers have completed the
 * 6-digit-code step-up and can be individually revoked from here, which
 * forces that specific browser back through OTP on its next login.
 */
export function SecuritySettingsPage() {
  const { isOwner, profile, user } = useAuth();
  // Deep link from My Account ("#your-data"): the section can render after data loads, so retry briefly.
  useEffect(() => {
    if (window.location.hash !== '#your-data') return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const el = document.getElementById('your-data');
      if (el) {
        el.scrollIntoView({ block: 'start' });
        window.clearInterval(timer);
      } else if (tries >= 20) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, []);
  const { toast } = useToast();

  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [mfaLoading, setMfaLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [unenrollTarget, setUnenrollTarget] = useState<MfaFactor | null>(null);

  const [auditLog, setAuditLog] = useState<AuditLogRow[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);

  const [signingOutOthers, setSigningOutOthers] = useState(false);

  const [sessions, setSessions] = useState<OwnSessionRow[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [sessionRevokeTarget, setSessionRevokeTarget] = useState<OwnSessionRow | null>(null);

  const [devices, setDevices] = useState<TrustedDeviceRow[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [revokeTarget, setRevokeTarget] = useState<TrustedDeviceRow | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const loadFactors = useCallback(async () => {
    setMfaLoading(true);
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (!error && data) {
      setFactors(data.totp as MfaFactor[]);
    }
    setMfaLoading(false);
  }, []);

  const loadAuditLog = useCallback(async () => {
    if (!isOwner || !profile) return;
    setAuditLoading(true);
    const { data, error } = await supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error) setAuditLog((data ?? []) as AuditLogRow[]);
    setAuditLoading(false);
  }, [isOwner, profile]);

  const loadDevices = useCallback(async () => {
    setDevicesLoading(true);
    try {
      const rows = await listTrustedDevices();
      setDevices(rows);
    } catch {
      setDevices([]);
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const [rows, currentId] = await Promise.all([listOwnSessions(), getCurrentSessionId()]);
      setSessions(rows);
      setCurrentSessionId(currentId);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFactors();
    loadAuditLog();
    loadDevices();
    loadSessions();
  }, [loadFactors, loadAuditLog, loadDevices, loadSessions]);

  if (!isOwner) {
    return (
      <DashboardLayout activeLabel="Security">
        <p className="text-sm text-text-secondary">Only the account owner can view security settings.</p>
      </DashboardLayout>
    );
  }

  const startEnroll = async () => {
    setEnrolling(true);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    if (error) {
      toast(
        error.message.includes('not enabled') || error.status === 404
          ? "Two-factor authentication isn't enabled for this Supabase project yet — turn it on under Authentication → MFA in the Supabase dashboard first."
          : `Could not start 2FA setup: ${error.message}`,
        'error'
      );
      setEnrolling(false);
      return;
    }
    setPendingFactorId(data.id);
    setQrCode(data.totp.qr_code);
    setSecret(data.totp.secret);
    setEnrolling(false);
  };

  const confirmEnroll = async () => {
    if (!pendingFactorId || verifyCode.length < 6) return;
    setVerifying(true);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: pendingFactorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: pendingFactorId,
        challengeId: challenge.id,
        code: verifyCode,
      });
      if (verifyError) throw verifyError;

      toast('Two-factor authentication is now enabled.', 'success');
      setQrCode(null);
      setSecret(null);
      setPendingFactorId(null);
      setVerifyCode('');
      await loadFactors();
    } catch (err) {
      toast(err instanceof Error ? `Incorrect code: ${err.message}` : 'That code was incorrect.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleUnenroll = async () => {
    if (!unenrollTarget) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: unenrollTarget.id });
    if (error) {
      toast(`Could not remove 2FA: ${error.message}`, 'error');
    } else {
      toast('Two-factor authentication removed.', 'info');
      await loadFactors();
    }
    setUnenrollTarget(null);
  };

  const signOutOthers = async () => {
    setSigningOutOthers(true);
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    setSigningOutOthers(false);
    if (error) toast(`Could not sign out other sessions: ${error.message}`, 'error');
    else toast('Every other session has been signed out.', 'success');
  };

  const handleRevokeSession = async () => {
    if (!sessionRevokeTarget) return;
    setRevokingSessionId(sessionRevokeTarget.id);
    try {
      await revokeOwnSession(sessionRevokeTarget.id);
      toast('That session has been signed out.', 'success');
      await loadSessions();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not sign out that session.', 'error');
    } finally {
      setRevokingSessionId(null);
      setSessionRevokeTarget(null);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    try {
      const data = await buildMyDataExport();
      downloadDataExport(data);
      toast('Your data export has started downloading.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not build your data export.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user?.email) return;
    setDeletingAccount(true);
    try {
      await deleteMyAccount(user.email);
      toast('Your account has been deleted.', 'info');
      await supabase.auth.signOut();
      window.location.href = '/';
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete your account.', 'error');
      setDeletingAccount(false);
      setDeleteConfirmOpen(false);
    }
  };

  const handleRevokeDevice = async () => {
    if (!revokeTarget) return;
    setRevokingId(revokeTarget.id);
    try {
      await revokeTrustedDevice(revokeTarget.id);
      toast(
        revokeTarget.is_current
          ? "That device is no longer trusted — you'll be asked for a code the next time you sign in from it."
          : 'That device is no longer trusted.',
        'success'
      );
      await loadDevices();
    } catch {
      toast('Could not remove that device. Please try again.', 'error');
    } finally {
      setRevokingId(null);
      setRevokeTarget(null);
    }
  };

  const verifiedFactor = factors.find((f) => f.status === 'verified');

  return (
    <DashboardLayout activeLabel="Security">
      <BackButton fallback="/dashboard/settings" label="Back to Settings" />
      <div className="mb-6 mt-3 flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <ShieldCheck size={24} />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">Security</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Two-factor authentication, sessions, and your account's audit trail.
          </p>
        </div>
      </div>

      {/* 2FA */}
      <div className="rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            <KeyRound size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Two-factor authentication</h2>
            <p className="text-xs text-text-secondary">Require an authenticator app code at sign-in.</p>
          </div>
        </div>

        <div className="mt-4">
          {mfaLoading ? (
            <div className="h-9 w-40 animate-pulse rounded-xl bg-bg-tertiary" />
          ) : verifiedFactor ? (
            <div className="flex items-center justify-between rounded-xl border border-success/25 bg-success-subtle px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle2 size={16} />
                2FA is enabled on your account
              </div>
              <button
                type="button"
                onClick={() => setUnenrollTarget(verifiedFactor)}
                className="focus-ring flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/10"
              >
                <Trash2 size={13} />
                Remove
              </button>
            </div>
          ) : qrCode ? (
            <div className="rounded-xl border border-border p-4">
              <p className="text-sm text-text-secondary">
                Scan this with an authenticator app (Google Authenticator, 1Password, Authy), then enter the
                6-digit code it shows.
              </p>
              <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <img src={qrCode} alt="2FA QR code" className="h-40 w-40 rounded-lg border border-border bg-bg-secondary p-2" />
                <div className="flex-1 space-y-3">
                  {secret && (
                    <p className="break-all rounded-lg bg-bg-tertiary px-3 py-2 text-xs text-text-secondary">
                      Can't scan? Enter manually: <span className="font-mono text-text-primary">{secret}</span>
                    </p>
                  )}
                  <input
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    inputMode="numeric"
                    className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3.5 py-2.5 text-sm text-text-primary"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={confirmEnroll}
                      disabled={verifyCode.length < 6 || verifying}
                      className="focus-ring rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-50"
                    >
                      {verifying ? 'Verifying…' : 'Verify & enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQrCode(null);
                        setSecret(null);
                        setPendingFactorId(null);
                        setVerifyCode('');
                      }}
                      className="focus-ring rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-primary"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEnroll}
              disabled={enrolling}
              className="focus-ring rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {enrolling ? 'Starting…' : 'Enable two-factor authentication'}
            </button>
          )}
        </div>
      </div>
      <PasskeysCard />
      {verifiedFactor && <RecoveryCodesPanel />}
      {/* Sessions */}
      <div className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            <LogOut size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Sessions</h2>
            <p className="text-xs text-text-secondary">You're signed in as {user?.email}.</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-text-secondary">
          If you think another device might be signed into your account, you can sign every other session out
          immediately — this browser stays signed in.
        </p>
        <button
          type="button"
          onClick={signOutOthers}
          disabled={signingOutOthers}
          className="focus-ring mt-3 rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-bg-tertiary disabled:opacity-50"
        >
          {signingOutOthers ? 'Signing out…' : 'Sign out of all other sessions'}
        </button>
      </div>

      {/* Active sessions (real per-session list, distinct from "sign out others" above) */}
      <div className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            <Globe2 size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Active sessions</h2>
            <p className="text-xs text-text-secondary">Everywhere you're currently signed in, with the option to sign out any one of them.</p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {sessionsLoading ? (
            <div className="space-y-2">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="h-14 w-full animate-pulse rounded-xl bg-bg-tertiary" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-text-secondary">No active sessions found.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    {describeUserAgent(s.user_agent)}
                    {s.id === currentSessionId && (
                      <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                        This session
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {s.ip ? `${s.ip} · ` : ''}Last active {new Date(s.refreshed_at ?? s.updated_at).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSessionRevokeTarget(s)}
                  disabled={revokingSessionId === s.id}
                  className="focus-ring flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  <LogOut size={13} />
                  Sign out
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Trusted devices */}
      <div className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            <Laptop size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Trusted devices</h2>
            <p className="text-xs text-text-secondary">
              Devices that have completed a 6-digit code check and can sign in without one again.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {devicesLoading ? (
            <div className="space-y-2">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="h-14 w-full animate-pulse rounded-xl bg-bg-tertiary" />
              ))}
            </div>
          ) : devices.length === 0 ? (
            <p className="text-sm text-text-secondary">
              No trusted devices yet — you'll be asked for a code the next time you sign in anywhere.
            </p>
          ) : (
            devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-border px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    {d.device_name || 'Unknown device'}
                    {d.is_current && (
                      <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Last used {new Date(d.last_used_at).toLocaleDateString()} · Expires{' '}
                    {new Date(d.expires_at).toLocaleDateString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRevokeTarget(d)}
                  disabled={revokingId === d.id}
                  className="focus-ring flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Audit log */}
      <div className="mt-4 rounded-2xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-tertiary text-text-secondary">
            <ScrollText size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Audit log</h2>
            <p className="text-xs text-text-secondary">Sensitive account actions, most recent first.</p>
          </div>
        </div>
        <div className="mt-4">
          {auditLoading ? (
            <AuditLogSkeleton />
          ) : auditLog.length === 0 ? (
            <p className="text-sm text-text-secondary">No sensitive actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wider text-text-muted">
                    <th className="pb-2 pr-4 font-semibold">Action</th>
                    <th className="pb-2 pr-4 font-semibold">By</th>
                    <th className="pb-2 font-semibold">When</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLog.map((row) => (
                    <tr key={row.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-4 text-text-primary">{ActionLabel(row.action)}</td>
                      <td className="py-2.5 pr-4 text-text-secondary">{row.actor_email ?? '—'}</td>
                      <td className="py-2.5 text-text-secondary">{new Date(row.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <AppLockCard />
      <HapticsCard />
      {/* Workspace-level export (Business / Enterprise, owner only) */}
<EnterpriseDataExportPanel />

      {/* Data export + account deletion */}
      <div id="your-data" className="mt-4 scroll-mt-24 rounded-2xl border border-danger/30 bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <UserX size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Your data</h2>
            <p className="text-xs text-text-secondary">Export everything Vireek has on your account, or delete it permanently.</p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={handleExportData}
            disabled={exporting}
            className="focus-ring flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-bg-tertiary disabled:opacity-50"
          >
            <Download size={14} />
            {exporting ? 'Preparing export…' : 'Export my data'}
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="focus-ring flex items-center justify-center gap-2 rounded-xl border border-danger/40 px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger/10"
          >
            <Trash2 size={14} />
            Delete my account
          </button>
        </div>
        <p className="mt-3 text-xs text-text-secondary">
          Deletion is immediate and permanent — calls, leads, jobs, and every other record tied to your account are removed, not just deactivated.
        </p>
      </div>

      <ConfirmDialog
        open={!!unenrollTarget}
        title="Remove two-factor authentication?"
        description="Your account will only require a password to sign in. You can re-enable 2FA at any time."
        confirmLabel="Yes, remove 2FA"
        onConfirm={handleUnenroll}
        onCancel={() => setUnenrollTarget(null)}
      />

      <ConfirmDialog
        open={!!revokeTarget}
        title="Remove this trusted device?"
        description={
          revokeTarget?.is_current
            ? "This is the device you're using right now. You'll need a fresh 6-digit code the next time you sign in from it."
            : `The next sign-in from "${revokeTarget?.device_name ?? 'this device'}" will require a 6-digit code again.`
        }
        confirmLabel="Yes, remove device"
        onConfirm={handleRevokeDevice}
        onCancel={() => setRevokeTarget(null)}
      />

      <ConfirmDialog
        open={!!sessionRevokeTarget}
        title="Sign out this session?"
        description={
          sessionRevokeTarget?.id === currentSessionId
            ? "This is the session you're using right now — signing it out will log you out immediately."
            : 'That device or browser will be signed out immediately and will need to sign in again.'
        }
        confirmLabel="Yes, sign out"
        onConfirm={handleRevokeSession}
        onCancel={() => setSessionRevokeTarget(null)}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete your account permanently?"
        description={`This cannot be undone. Every call, lead, job, and setting tied to your account will be permanently deleted. Type your email address (${user?.email ?? ''}) to confirm.`}
        confirmPhrase={user?.email ?? ''}
        confirmLabel={deletingAccount ? 'Deleting…' : 'Yes, delete my account'}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </DashboardLayout>
  );
}
