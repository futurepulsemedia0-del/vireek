import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlag';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { CodeTabs } from '@/components/developers/CodeTabs';
import { QUICKSTARTS } from '../../supabase/functions/api-v1/quickstarts';
import { PublisherPanel } from '@/components/agent-marketplace/PublisherPanel';
import { InstallDialog } from '@/components/agent-marketplace/InstallDialog';
import { useStepUp } from '@/components/security/StepUpProvider';
import { StepUpCancelledError } from '@/lib/stepUpCore';
import { fetchAudit, fetchInstalls, fetchPublishedAgents, fetchRuns, fetchScopes, fetchVersionsForAgents, installAgent, setInstallStatus, type MarketplaceAgent } from '@/lib/agentMarketplace';
import { API_SCOPES, DEFAULT_API_SCOPES, SCOPE_LABELS, createApiKey, listApiKeys, revokeApiKey, rotateApiKey, type ApiKeyRow, type ApiScope } from '@/lib/apiKeys';
import { canReplay, friendlyReplayError } from '@/lib/webhookDeliveries';
import { fetchDeliveries, replayDelivery } from '@/lib/webhookDeliveriesApi';
import { developerHubCopy } from '@/lib/developerHubCopy';
import { daysUntilSunset } from '../../supabase/functions/_shared/lifecycle/deprecations';
import { DEPRECATION_REGISTRY } from '../../supabase/functions/_shared/lifecycle/registry';

type Copy = ReturnType<typeof developerHubCopy>;
const TABS = ['discover', 'installed', 'docs', 'keys', 'webhooks', 'versions', 'partner', 'audit'] as const;
type Tab = (typeof TABS)[number];
const BTN = 'focus-ring inline-flex min-h-9 items-center rounded-xl border border-border px-3 text-sm text-text-primary hover:bg-bg-tertiary disabled:opacity-50';
const ON = 'border-accent bg-accent/10 text-accent';
const PRIMARY = 'focus-ring inline-flex min-h-9 items-center rounded-xl bg-cta px-3 text-sm font-medium text-on-cta disabled:opacity-50';
const MUTED = 'text-sm text-text-secondary';
const CHIP = 'rounded-full bg-bg-tertiary px-2 py-0.5 text-[11px] text-text-secondary';
const DOCS = [['/developers/api-reference', 'docApi'], ['/developers/quickstarts', 'docQuick'], ['/developers/webhooks', 'docHooks'], ['/developers/api-basics', 'docBasics'], ['/developers/cli', 'docCli'], ['/developers/changelog', 'docLog']] as const;

/** Loads data for the mounted panel. `load` must be referentially stable. */
function Loader<T>({ load, c, children }: { load: () => Promise<T>; c: Copy; children: (data: T, reload: () => void) => ReactNode }) {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ data }),
      () => live && setState({ failed: true }),
    );
    return () => { live = false; };
  }, [load, nonce]);
  if (state.failed) return <Card interactive={false} padding="md"><p role="alert" className="text-sm text-danger">{c.error}</p><button type="button" className={`${BTN} mt-3`} onClick={() => { setState({}); reload(); }}>{c.retry}</button></Card>;
  if (state.data === undefined) return <div role="status" aria-label={c.loading} className="h-60 animate-pulse rounded-2xl bg-bg-tertiary" />;
  return <>{children(state.data, reload)}</>;
}

const loadCatalog = async () => {
  const agents = await fetchPublishedAgents();
  const [versions, scopes, installs] = await Promise.all([fetchVersionsForAgents(agents.map((a) => a.id)), fetchScopes(), fetchInstalls()]);
  return { agents, versions, scopes, installs };
};
const loadInstalls = async () => {
  const [installs, agents, runs] = await Promise.all([fetchInstalls(), fetchPublishedAgents(), fetchRuns(200)]);
  return { installs, runs, names: new Map(agents.map((a) => [a.id, a.name])) };
};

const Empty = ({ c }: { c: Copy }) => <Card interactive={false} padding="md"><p className={MUTED}>{c.empty}</p></Card>;

function Discover({ c }: { c: Copy }) {
  const { toast } = useToast();
  const { isOwner, permissions } = useAuth();
  const canInstall = isOwner || permissions.can_manage_security;
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [picked, setPicked] = useState<MarketplaceAgent | null>(null);
  return (
    <Loader c={c} load={loadCatalog}>{({ agents, versions, scopes: catalog, installs }, reload) => {
      const categories = [...new Set(agents.map((a) => a.category))];
      const list = agents.filter((a) => (!category || a.category === category) && `${a.name} ${a.tagline}`.toLowerCase().includes(q.trim().toLowerCase()));
      return (
        <>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={c.search} aria-label={c.search} className="focus-ring mb-4 w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-text-primary" />
          <div className="mb-4 flex flex-wrap gap-2">
            {['', ...categories].map((k) => <button key={k || 'all'} type="button" aria-pressed={category === k} className={`${BTN} ${category === k ? ON : ''}`} onClick={() => setCategory(k)}>{k || c.all}</button>)}
          </div>
          {list.length === 0 ? <Empty c={c} /> : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((a) => {
              const scopes = versions.find((v) => v.id === a.current_version_id)?.manifest.scopes ?? [];
              return (
                <li key={a.id}><Card interactive={false} padding="md" className="h-full">
                  <h2 className="font-semibold text-text-primary">{a.name}</h2>
                  <p className={`mt-1 ${MUTED}`}>{a.tagline}</p>
                  <p className="mt-2 text-xs text-text-secondary">{a.publisher_name} · {a.pricing_model === 'free' ? c.free : c.paid}</p>
                  <p className="mt-3 text-xs font-medium text-text-primary">{c.access}</p>
                  <div className="my-2 flex flex-wrap gap-1">{scopes.map((s) => <span key={s} dir="ltr" className={CHIP}>{s}</span>)}</div>
                  {installs.some((i) => i.agent_id === a.id && i.status !== 'revoked')
                    ? <span className={CHIP}>{c.installed}</span>
                    : <button type="button" className={PRIMARY} disabled={!canInstall || scopes.length === 0} onClick={() => setPicked(a)}>{c.manage}</button>}
                </Card></li>
              );
            })}</ul>
          )}
          <InstallDialog
            open={picked !== null}
            agent={picked}
            version={versions.find((v) => v.id === picked?.current_version_id) ?? null}
            scopes={catalog}
            onCancel={() => setPicked(null)}
            onSubmit={async (v) => {
              if (!picked) return;
              try {
                await installAgent(picked.id, v.scopes, v.maxRunsPerDay, v.maxMonthlySpendCents);
                setPicked(null);
                reload();
              } catch {
                toast(c.actionFailed, 'error');
              }
            }}
          />
        </>
      );
    }}</Loader>
  );
}

function Installed({ c }: { c: Copy }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const toggle = async (id: string, next: 'active' | 'paused', reload: () => void) => {
    setBusy(true);
    try { await setInstallStatus(id, next); reload(); } catch { toast(c.actionFailed, 'error'); } finally { setBusy(false); }
  };
  return (
    <Loader c={c} load={loadInstalls}>{({ installs, names, runs }, reload) => installs.length === 0 ? <Empty c={c} /> : (
      <ul className="space-y-3">{installs.map((i) => {
        const mine = runs.filter((r) => r.install_id === i.id);
        const bad = mine.filter((r) => r.status === 'failed' || r.status === 'blocked').length;
        return (
          <li key={i.id}><Card interactive={false} padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium text-text-primary">{names.get(i.agent_id) ?? i.agent_id.slice(0, 8)}</p>
              <p className={`text-xs ${bad > 0 ? 'text-danger' : 'text-text-secondary'}`}>{c.runs}: {mine.length} · {c.st_dead}: {bad} · {c.lastRun}: {mine[0] ? new Date(mine[0].created_at).toLocaleString() : c.never}</p>
              <div className="mt-1 flex flex-wrap gap-1">{i.granted_scopes.map((s) => <span key={s} dir="ltr" className={CHIP}>{s}</span>)}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className={CHIP}>{c[`st_${i.status}`]}</span>
              {i.status !== 'revoked' && <button type="button" disabled={busy} className={BTN} onClick={() => void toggle(i.id, i.status === 'active' ? 'paused' : 'active', reload)}>{i.status === 'active' ? c.pause : c.resume}</button>}
            </div>
          </Card></li>
        );
      })}</ul>
    )}</Loader>
  );
}

function Keys({ c }: { c: Copy }) {
  const { toast } = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const { withStepUp } = useStepUp();
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<ApiScope[]>(DEFAULT_API_SCOPES);
  const [secret, setSecret] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const fail = (e: unknown) => { if (!(e instanceof StepUpCancelledError)) toast(c.actionFailed, 'error'); };
  const create = async () => {
    if (!user || !name.trim() || chosen.length === 0) return;
    setBusy(true);
    try {
      const { rawKey } = await withStepUp(() => createApiKey(name.trim(), chosen, user.id));
      setSecret(rawKey); setName(''); setVersion((v) => v + 1);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const rotate = async (k: ApiKeyRow) => {
    if (!user) return;
    setBusy(true);
    try {
      const { rawKey } = await withStepUp(() => rotateApiKey(k, user.id));
      setSecret(rawKey); setVersion((v) => v + 1);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const revoke = async (id: string, reload: () => void) => {
    setBusy(true);
    try { await withStepUp(() => revokeApiKey(id)); setPending(null); reload(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <>
      <Card interactive={false} padding="md" className="mb-4">
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={c.keyName} aria-label={c.keyName} className="focus-ring min-h-9 flex-1 rounded-xl border border-border bg-transparent px-3 text-sm text-text-primary" />
          <button type="button" className={PRIMARY} disabled={busy || !name.trim() || chosen.length === 0} onClick={() => void create()}>{c.newKey}</button>
          <Link className={BTN} to="/dashboard/settings/api-keys">{c.createKey}</Link>
        </div>
        <fieldset className="mt-3 flex flex-wrap gap-3">
          <legend className="sr-only">{c.access}</legend>
          {API_SCOPES.map((s) => (
            <label key={s} className="flex items-center gap-1 text-xs text-text-secondary">
              <input type="checkbox" checked={chosen.includes(s)} onChange={(e) => setChosen((prev) => (e.target.checked ? [...prev, s] : prev.filter((x) => x !== s)))} />
              <span title={SCOPE_LABELS[s]} dir="ltr">{s}</span>
            </label>
          ))}
        </fieldset>
        {secret && (
          <div role="status" className="mt-3 rounded-xl bg-warning-subtle p-3">
            <p className="text-sm text-warning">{c.copyOnce}</p>
            <code dir="ltr" className="block select-all break-all text-sm text-text-primary">{secret}</code>
            <button type="button" className={`${BTN} mt-2`} onClick={() => setSecret(null)}>{c.done}</button>
          </div>
        )}
      </Card>
      <Loader key={version} c={c} load={listApiKeys}>{(keys, reload) => keys.length === 0 ? <Empty c={c} /> : (
        <ul className="space-y-3">{keys.map((k) => (
          <li key={k.id}><Card interactive={false} padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium text-text-primary">{k.name} <code dir="ltr" className={CHIP}>{k.key_prefix}…</code></p>
              <p className="mt-1 text-xs text-text-secondary" dir="auto">{k.scopes.join(', ')}</p>
              <p className="text-xs text-text-secondary">{c.lastUsed}: {k.last_used_at ? new Date(k.last_used_at).toLocaleString() : c.never}</p>
            </div>
            {k.revoked_at ? <span className={CHIP}>{c.revoked}</span> : pending === k.id ? (
              <div className="flex gap-2">
                <button type="button" disabled={busy} className={`${BTN} text-danger`} onClick={() => void revoke(k.id, reload)}>{c.confirm}</button>
                <button type="button" disabled={busy} className={BTN} onClick={() => setPending(null)}>{c.cancel}</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button type="button" disabled={busy} className={BTN} onClick={() => void rotate(k)}>{c.rotate}</button>
                <button type="button" disabled={busy} className={BTN} onClick={() => setPending(k.id)}>{c.revoke}</button>
              </div>
            )}
          </Card></li>
        ))}</ul>
      )}</Loader>
    </>
  );
}

function Webhooks({ c, ownerId }: { c: Copy; ownerId: string }) {
  const { toast } = useToast();
  const [failedOnly, setFailedOnly] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => fetchDeliveries(ownerId), [ownerId]);
  const replay = async (id: string, reload: () => void) => {
    setBusy(id);
    try { await replayDelivery(id); reload(); } catch (e) { toast(friendlyReplayError(e), 'error'); } finally { setBusy(null); }
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" aria-pressed={failedOnly} className={`${BTN} ${failedOnly ? ON : ''}`} onClick={() => setFailedOnly((v) => !v)}>{c.failedOnly}</button>
        <Link className={BTN} to="/dashboard/webhook-deliveries">{c.openLog}</Link>
      </div>
      <Loader c={c} load={load}>{(rows, reload) => {
        const list = failedOnly ? rows.filter((d) => d.status === 'dead') : rows;
        return list.length === 0 ? <Empty c={c} /> : (
          <ul className="max-h-[32rem] space-y-2 overflow-y-auto">{list.map((d) => (
            <li key={d.id}><Card interactive={false} padding="md" className="flex flex-wrap items-center justify-between gap-2">
              <code dir="ltr" className="text-sm text-text-primary">{d.eventType}</code>
              <span className="text-xs text-text-secondary">{new Date(d.createdAt).toLocaleString()} · {c.attempts}: {d.attempts} {d.lastStatusCode ?? ''}</span>
              <span className={CHIP}>{c[`st_${d.status}`]}</span>
              {canReplay(d) && <button type="button" disabled={busy !== null} className={BTN} onClick={() => void replay(d.id, reload)}>{c.replay}</button>}
            </Card></li>
          ))}</ul>
        );
      }}</Loader>
    </>
  );
}

export function DeveloperHubPage() {
  const { i18n } = useTranslation();
  const c = developerHubCopy(i18n.language);
  const { user, profile, isOwner, permissions } = useAuth();
  const { isEnabled } = useFeatureFlags();
  const [params, setParams] = useSearchParams();
  const canManage = isOwner || permissions.can_manage_security;
  const visible = TABS.filter((t) => {
    if (t === 'keys') return isOwner;
    if (t === 'webhooks') return isOwner && isEnabled('public_api_v2');
    if (t === 'installed' || t === 'audit') return canManage;
    return true;
  });
  const tab: Tab = visible.find((t) => t === params.get('tab')) ?? 'discover';
  const now = Date.now();

  return (
    <DashboardLayout activeLabel="Developer Hub">
      <div dir={i18n.dir()}>
        <h1 className="text-2xl font-bold text-text-primary">{c.title}</h1>
        <p className={`mb-4 mt-1 ${MUTED}`}>{c.subtitle}</p>
        <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border" aria-label={c.title}>
          {visible.map((t) => <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} className={`focus-ring min-h-11 shrink-0 border-b-2 px-3 text-sm ${tab === t ? 'border-accent font-semibold text-text-primary' : 'border-transparent text-text-secondary'}`} onClick={() => setParams({ tab: t }, { replace: true })}>{c[t]}</button>)}
        </nav>

        {tab === 'discover' && <Discover c={c} />}
        {tab === 'installed' && (
          <>
            <Link className={`${BTN} mb-4`} to="/dashboard/agent-marketplace">{c.manageInstalls}</Link>
            <Installed c={c} />
          </>
        )}
        {tab === 'docs' && (
          <>
            <ul className="grid gap-3 sm:grid-cols-3">{DOCS.map(([to, k]) => <li key={to}><Link to={to} className={`${BTN} w-full`}>{c[k]}</Link></li>)}</ul>
            {QUICKSTARTS.map((q) => (
              <Card interactive={false} padding="md" className="mt-4" key={q.filename}>
                <h2 className="font-semibold text-text-primary" dir="auto">{q.title}</h2>
                <p className="mb-2 font-mono text-xs text-text-secondary" dir="ltr">{q.filename}</p>
                <div dir="ltr"><CodeTabs label={q.title} tabs={[{ id: q.language, label: q.language === 'python' ? 'Python' : 'JavaScript', source: q.code }]} /></div>
              </Card>
            ))}
          </>
        )}
        {tab === 'keys' && <Keys c={c} />}
        {tab === 'webhooks' && profile?.id && <Webhooks c={c} ownerId={profile.id} />}
        {tab === 'versions' && (DEPRECATION_REGISTRY.length === 0 ? <Card interactive={false} padding="md"><p className={MUTED}>{c.noDeprecations}</p></Card> : (
          <ul className="space-y-3">{DEPRECATION_REGISTRY.map((d) => (
            <li key={d.id}><Card interactive={false} padding="md"><h2 className="font-semibold text-text-primary">{d.title}</h2><p className={MUTED}>{d.summary}</p>
              {Number.isFinite(daysUntilSunset(d, now)) && <p className="mt-2 text-sm text-warning">{Math.max(0, daysUntilSunset(d, now))} {c.daysLeft}</p>}
            </Card></li>
          ))}</ul>
        ))}
        {tab === 'partner' && user && <PublisherPanel userId={user.id} />}
        {tab === 'audit' && (
          <Loader c={c} load={fetchAudit}>{(entries) => entries.length === 0 ? <Empty c={c} /> : (
            <ul className="space-y-2">{entries.map((e) => (
              <li key={e.id}><Card interactive={false} padding="md" className="flex flex-wrap justify-between gap-2"><code dir="ltr" className="text-sm text-text-primary">{e.event}</code><code dir="ltr" className="text-xs text-text-secondary">{e.hash.slice(0, 12)}</code></Card></li>
            ))}</ul>
          )}</Loader>
        )}
      </div>
    </DashboardLayout>
  );
}
