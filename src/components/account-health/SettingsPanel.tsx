import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { SETTINGS_GROUPS, SETTINGS_REGISTRY, getEntry, type SettingsEntry, type SettingsGroupId } from '@/lib/settings/registry';
import { resolveAccess, type PermissionMap } from '@/lib/settings/access';
import { searchSettings } from '@/lib/settings/search';
import type { AccountSnapshot } from '@/lib/accountHealthApi';
import type { UsageSnapshot } from '@/lib/usageLimits';
import { formatRelativeTime } from '@/lib/format';
import { ACCOUNT_HEALTH_NS } from '@/i18n/accountHealthNamespace';

/** Audit-log table -> settings entry. Only real audit rows produce a "changed" line. */
const TABLE_TO_SETTING: Record<string, string> = {
  business_profile: 'business-profile',
  team_members: 'team',
  api_keys: 'api-keys',
  service_areas: 'business-profile',
};

const RECENT_MAX = 4;
const recentKey = (userId: string) => `vireek:recent-settings:${userId}`;

function readRecent(userId: string): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(recentKey(userId)) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

interface Props {
  userId: string;
  isOwner: boolean;
  permissions: PermissionMap;
  snapshot: AccountSnapshot | null;
  usage: UsageSnapshot | null;
}

export function SettingsPanel({ userId, isOwner, permissions, snapshot, usage }: Props) {
  const { t, i18n } = useTranslation(ACCOUNT_HEALTH_NS);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<SettingsGroupId | null>(null);
  const [recent, setRecent] = useState(() => readRecent(userId));
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to search, unless the person is already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const visible = useMemo(
    () =>
      SETTINGS_REGISTRY.map((entry) => ({ entry, access: resolveAccess(entry, { isOwner, permissions }) })).filter((x) => x.access.state !== 'hidden'),
    [isOwner, permissions],
  );
  const label = (e: SettingsEntry) => t(`settings.hub.entries.${e.id}.label`, { ns: 'dashboard', defaultValue: e.label });
  const description = (e: SettingsEntry) => t(`settings.hub.entries.${e.id}.description`, { ns: 'dashboard', defaultValue: e.description });

  const searching = query.trim().length > 0;
  const hits = searching ? searchSettings(query, visible.map((x) => x.entry)) : [];
  const byId = new Map(visible.map((x) => [x.entry.id, x]));
  const rows = searching
    ? hits.flatMap((h) => byId.get(h.entry.id) ?? [])
    : visible.filter((x) => !group || x.entry.group === group);
  const groups = SETTINGS_GROUPS.filter((g) => visible.some((x) => x.entry.group === g.id));

  const remember = (id: string) => {
    const next = [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
    setRecent(next);
    try {
      window.localStorage.setItem(recentKey(userId), JSON.stringify(next));
    } catch {
      /* private mode: recents are a convenience only */
    }
  };

  const values: Record<string, string | undefined> = {};
  if (snapshot) {
    const { openDays, serviceAreaCount } = snapshot.signals;
    if (openDays !== null) {
      values['business-profile'] = openDays
        ? [t('value.openDays', { count: openDays }), serviceAreaCount ? t('value.areas', { count: serviceAreaCount }) : ''].filter(Boolean).join(', ')
        : t('value.noHours');
    }
    if (snapshot.teamMembers !== null) values.team = t('value.members', { count: snapshot.teamMembers });
    if (snapshot.apiKeys) values['api-keys'] = t('value.keys', { count: snapshot.apiKeys.filter((k) => !k.revoked_at).length });
    if (snapshot.passkeys !== null) values.security = t('detail.passkeys', { count: snapshot.passkeys });
    if (snapshot.sessions !== null) values.sessions = t('value.sessions', { count: snapshot.sessions });
  }
  if (isOwner && usage) {
    values.billing = usage.unlimited
      ? t('detail.unlimited', { used: Math.round(usage.used) })
      : t('detail.minutes', { used: Math.round(usage.used), total: usage.capacity });
  }

  const changed = new Map<string, { actor: string | null; at: string }>();
  for (const c of snapshot?.changes ?? []) {
    const id = TABLE_TO_SETTING[c.table];
    if (id && !changed.has(id)) changed.set(id, c); // newest first
  }
  const chip = (active: boolean) =>
    `focus-ring min-h-touch shrink-0 rounded-full border px-4 text-sm transition-colors duration-fast ${
      active ? 'border-accent bg-accent/10 font-semibold text-text-primary' : 'border-border text-text-secondary hover:bg-surface-muted'
    }`;

  return (
    <div className="space-y-4">
      <div role="search">
        <label htmlFor="health-settings-search" className="sr-only">{t('search.label')}</label>
        <Input
          ref={searchRef}
          id="health-settings-search"
          type="search"
          autoComplete="off"
          placeholder={t('search.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            const first = rows[0];
            if (e.key === 'Enter' && searching && first?.access.state === 'allowed') {
              remember(first.entry.id);
              navigate(first.entry.route);
            }
          }}
        />
      </div>
      <p className="sr-only" aria-live="polite">{searching ? t('search.results', { count: rows.length }) : ''}</p>

      {!searching && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button type="button" aria-pressed={!group} onClick={() => setGroup(null)} className={chip(!group)}>{t('search.all')}</button>
          {groups.map((g) => (
            <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={chip(group === g.id)}>
              {t(`settings.hub.groups.${g.id}`, { ns: 'dashboard', defaultValue: g.label })}
            </button>
          ))}
        </div>
      )}

      {!searching && !group && recent.length > 0 && (
        <nav aria-label={t('search.recent')} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-secondary">{t('search.recent')}</span>
          {recent.map((id) => {
            const e = getEntry(id);
            return e && byId.get(id)?.access.state === 'allowed' ? (
              <Link key={id} to={e.route} className="focus-ring inline-flex min-h-touch items-center rounded-control px-2 text-sm font-medium text-accent hover:underline">
                {label(e)}
              </Link>
            ) : null;
          })}
        </nav>
      )}

      {rows.length === 0 ? (
        <Card padding="md" interactive={false}><p className="text-sm text-text-secondary">{t('search.empty')}</p></Card>
      ) : (
        <Card padding="none" interactive={false}>
          <ul className="divide-y divide-border">
            {rows.map(({ entry, access }) => {
              const stamp = changed.get(entry.id);
              const body = (
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">{label(entry)}</p>
                    <p className="text-xs text-text-secondary">{description(entry)}</p>
                    {access.state === 'locked' && (
                      <p className="mt-1 text-xs text-text-secondary">{access.reason === 'owner' ? t('search.lockedOwner') : t('search.lockedPermission')}</p>
                    )}
                  </div>
                  <div className="text-start sm:text-end">
                    {values[entry.id] && <p className="text-sm text-text-primary">{values[entry.id]}</p>}
                    {stamp && (
                      <p className="text-xs text-text-muted">
                        {stamp.actor ? t('search.changedBy', { who: stamp.actor, when: formatRelativeTime(stamp.at, Date.now(), i18n.language) }) : t('search.changed', { when: formatRelativeTime(stamp.at, Date.now(), i18n.language) })}
                      </p>
                    )}
                  </div>
                </div>
              );
              return (
                <li key={entry.id} aria-disabled={access.state === 'locked' || undefined}>
                  {access.state === 'locked' ? body : (
                    <Link to={entry.route} onClick={() => remember(entry.id)} className="focus-ring block hover:bg-surface-muted">{body}</Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
