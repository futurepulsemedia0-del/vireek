import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/Skeleton';
import { useAuth, type UserPermissions } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { ROLE_PERMISSION_LABELS, assignCustomRole, deleteCustomRole, fetchCustomRoles, saveCustomRole, type CustomRole } from '@/lib/enterpriseSecurity';
import { effectivePermission, fetchAccessMembers, offboardMember, permissionConflicts, type AccessMember } from '@/lib/teamAccess';
import { AccessHistory, OffboardingCard } from '@/components/team/TeamAccessExtras';
import i18n from '@/i18n';
import en from '@/locales/en/teamAccess.json';
import fa from '@/locales/fa/teamAccess.json';

i18n.addResourceBundle('en', 'teamAccess', en, true, true);
i18n.addResourceBundle('fa', 'teamAccess', fa, true, true);

const KEYS = Object.keys(ROLE_PERMISSION_LABELS) as (keyof UserPermissions)[];
const FIELD = 'min-h-11 w-full rounded-lg border border-border bg-transparent px-3 text-sm text-text-primary sm:w-auto';
const LINKS = [
  ['/dashboard/team', 'Directory'], ['/dashboard/team/org-chart', 'Org chart'], ['/dashboard/time-off', 'Time off'],
  ['/dashboard/technician-performance', 'Performance'], ['/dashboard/training', 'Training'], ['/dashboard/team-chat', 'Team chat'],
] as const;
const nameOf = (m: AccessMember) => m.member_name || m.member_email;

export function TeamAccessPage() {
  const { t } = useTranslation('teamAccess');
  const { user, isOwner } = useAuth();
  const { toast } = useToast();
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [members, setMembers] = useState<AccessMember[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [viewId, setViewId] = useState('');
  const [confirmId, setConfirmId] = useState('');

  const load = useCallback(async () => {
    if (!user || !isOwner) return;
    try {
      const [r, m] = await Promise.all([fetchCustomRoles(), fetchAccessMembers(user.id)]);
      setRoles(r.filter((x) => x.user_id === user.id));
      setMembers(m.filter((x) => x.role !== 'owner'));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [user, isOwner]);
  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      await load();
      toast(done, 'success');
    } catch {
      toast(t('teamAccess.failed', 'That change could not be saved.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const viewed = members.find((m) => m.id === viewId);
  const viewedRole = roles.find((r) => r.id === viewed?.custom_role_id);
  const saved = t('teamAccess.saved', 'Saved.');

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">{t('teamAccess.title', 'Team access')}</h1>
        <nav className="flex flex-wrap gap-4 text-sm text-text-secondary">
          {LINKS.map(([to, label]) => <Link key={to} to={to} className="underline-offset-4 hover:underline">{t(`teamAccess.link.${label}`, label)}</Link>)}
        </nav>

        {!isOwner ? (
          <Card className="p-6 text-text-secondary">{t('teamAccess.ownerOnly', 'Only the account owner can manage access.')}</Card>
        ) : state === 'loading' ? (
          <Skeleton className="h-48 w-full" />
        ) : state === 'error' ? (
          <Card className="space-y-3 p-6">
            <p role="alert" className="text-text-primary">{t('teamAccess.loadError', 'Access settings could not be loaded.')}</p>
            <Button onClick={() => { setState('loading'); void load(); }}>{t('teamAccess.retry', 'Retry')}</Button>
          </Card>
        ) : (
          <>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold text-text-primary">{t('teamAccess.matrix', 'Role permissions')}</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-text-primary">
                  <thead>
                    <tr className="border-b border-border">
                      <th />
                      <th className="p-2">{t('teamAccess.owner', 'Owner')}</th>
                      {roles.map((r) => (
                        <th key={r.id} className="p-2">
                          <input
                            key={r.name} defaultValue={r.name} maxLength={60} disabled={busy} aria-label={`${t('teamAccess.rename')}: ${r.name}`}
                            className="w-28 rounded border border-transparent bg-transparent text-center font-semibold hover:border-border focus:border-border"
                            onBlur={(e) => { const n = e.target.value.trim(); if (n.length > 1 && n !== r.name) void run(() => saveCustomRole(user!.id, n, r.permissions, r.id), saved); else e.target.value = r.name; }}
                          />
                          <button type="button" disabled={busy} className="block w-full text-xs font-normal text-text-secondary underline" onClick={() => setConfirmId(r.id)}>{t('teamAccess.remove')}</button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {KEYS.map((k) => (
                      <tr key={k} className="border-b border-border">
                        <th scope="row" className="p-2 text-start font-normal">{t(`teamAccess.perm.${k}`, ROLE_PERMISSION_LABELS[k])}</th>
                        <td className="p-2 text-center"><input type="checkbox" checked disabled aria-label={ROLE_PERMISSION_LABELS[k]} /></td>
                        {roles.map((r) => (
                          <td key={r.id} className="p-2 text-center">
                            <input
                              type="checkbox" className="h-5 w-5 accent-primary" disabled={busy}
                              aria-label={`${r.name}: ${ROLE_PERMISSION_LABELS[k]}`}
                              checked={Boolean(r.permissions[k])}
                              onChange={(e) => void run(() => saveCustomRole(user!.id, r.name, { ...r.permissions, [k]: e.target.checked }, r.id), saved)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {roles.filter((r) => r.id === confirmId).map((r) => (
                <div key={r.id} role="alert" className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
                  <span>{t('teamAccess.removeSure')}</span>
                  <Button disabled={busy} onClick={() => void run(async () => { await deleteCustomRole(r.id); setConfirmId(''); }, saved)}>{t('teamAccess.remove')}: {r.name}</Button>
                  <button type="button" className="underline" onClick={() => setConfirmId('')}>✕</button>
                </div>
              ))}
              {roles.flatMap((r) => permissionConflicts(r.permissions).map(([a, b]) => (
                <p key={r.id + a} className="text-sm text-text-secondary">▲ {t('teamAccess.conflict', { role: r.name, a: t(`teamAccess.perm.${a}`), b: t(`teamAccess.perm.${b}`) })}</p>
              )))}
              <div className="flex flex-wrap gap-2">
                <input className={FIELD} value={roleName} maxLength={60} onChange={(e) => setRoleName(e.target.value)} placeholder={t('teamAccess.newRole', 'New role name')} aria-label={t('teamAccess.newRole', 'New role name')} />
                <Button disabled={busy || roleName.trim().length < 2} onClick={() => void run(async () => { await saveCustomRole(user!.id, roleName, {}); setRoleName(''); }, saved)}>
                  {t('teamAccess.addRole', 'Add role')}
                </Button>
              </div>
            </Card>

            {members.length === 0 ? (
              <Card className="p-6 text-text-secondary">{t('teamAccess.empty', 'No team members yet. Invite someone from the directory.')}</Card>
            ) : (
              <>
                <Card className="space-y-3 p-4">
                  <h2 className="font-semibold text-text-primary">{t('teamAccess.viewAs', 'View as')}</h2>
                  <div className="flex flex-wrap gap-2">
                    <select className={FIELD} value={viewId} onChange={(e) => setViewId(e.target.value)} aria-label={t('teamAccess.member', 'Team member')}>
                      <option value="">{t('teamAccess.pick', 'Choose a member')}</option>
                      {members.map((m) => <option key={m.id} value={m.id}>{nameOf(m)}</option>)}
                    </select>
                    {viewed && (
                      <select className={FIELD} disabled={busy} value={viewed.custom_role_id ?? ''} onChange={(e) => void run(() => assignCustomRole(viewed.id, e.target.value || null), saved)} aria-label={t('teamAccess.role', 'Custom role')}>
                        <option value="">{t('teamAccess.noRole', 'No custom role')}</option>
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    )}
                  </div>
                  {viewed && <p className="text-sm text-text-secondary"><bdi>{viewed.member_email}</bdi> · {viewed.role} · {viewed.invite_status}</p>}
                  {viewed && (
                    <ul className="grid gap-1 text-sm sm:grid-cols-2">
                      {KEYS.map((k) => {
                        const ok = effectivePermission(k, viewed.role, viewed.permissions, viewedRole?.permissions);
                        return <li key={k} className={ok ? 'text-text-primary' : 'text-text-secondary'}>{ok ? '✓' : '✕'} {t(`teamAccess.perm.${k}`, ROLE_PERMISSION_LABELS[k])}</li>;
                      })}
                    </ul>
                  )}
                </Card>

                <OffboardingCard members={members} busy={busy} onFinish={(leave, next) => void run(async () => { await offboardMember(leave, next); setViewId(''); }, t('teamAccess.done'))} />
              </>
            )}
            <AccessHistory ownerId={user!.id} version={members.length + JSON.stringify(roles) + members.map((m) => m.custom_role_id).join()} />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
