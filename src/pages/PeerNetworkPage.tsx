import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { networkApi } from '@/lib/contractorNetworkApi';
import { TRADE_CATEGORY_LABELS, TRADE_CATEGORY_OPTIONS } from '@/lib/laborMarketplace';
import {
  DEFAULT_REFERRAL_FEE_PCT, STATUS_LABELS, describeNetworkError, formatMoney,
  parseDollarsToCents, type NetworkHandoff,
} from '@/lib/contractorNetwork';

interface Job { id: string; customer_name: string | null; service_type: string | null; address: string | null }

const TABS = [
  ['Demand', '/dashboard/demand-exchange'],
  ['Mutual aid', '/dashboard/emergency-network'],
  ['Community', '/dashboard/network'],
  ['Jobs & talent', '/dashboard/job-board'],
  ['Capacity', '/dashboard/network/capacity-exchange'],
  ['All handoffs', '/dashboard/network/handoffs'],
] as const;
const card = 'rounded-xl border border-border bg-bg-secondary p-4';
const option = (on: boolean) =>
  `focus-ring mb-2 block min-h-11 w-full rounded-lg border px-3 py-2 text-left ${on ? 'border-accent bg-bg-tertiary' : 'border-border'}`;

export function PeerNetworkPage() {
  const { toast } = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [recent, setRecent] = useState<NetworkHandoff[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [job, setJob] = useState<Job | null>(null);
  const [trade, setTrade] = useState('');
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [value, setValue] = useState('');
  const [fee, setFee] = useState(DEFAULT_REFERRAL_FEE_PCT);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const [peers, setPeers] = useState<{ peer_id: string; name: string }[]>([]);
  const [peer, setPeer] = useState('');
  const [member, setMember] = useState(true);
  const [joinPhone, setJoinPhone] = useState('');

  const load = useCallback(async () => {
    try {
      const [res, list] = await Promise.all([
        supabase.from('jobs').select('id, customer_name, service_type, address')
          .order('created_at', { ascending: false }).limit(8),
        networkApi.listHandoffs(),
      ]);
      if (res.error) throw res.error;
      const found = await supabase.rpc('list_network_peers');
      if (found.error && found.error.message !== 'NOT_A_MEMBER') throw found.error;
      setMember(!found.error);
      setPeers(found.data ?? []);
      setJobs((res.data ?? []) as Job[]);
      setRecent(list.slice(0, 7));
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const cents = value.trim() ? parseDollarsToCents(value) : null;
  const valueOk = !value.trim() || cents !== null;
  const canSend = !!job?.customer_name && !!trade && !!peer && agreed && valueOk && !!(phone.trim() || job.address) && !busy;

  const pick = (j: Job) => { setJob(j); requestId.current = crypto.randomUUID(); setAgreed(false); setPhone(''); setValue(''); };

  const send = async () => {
    if (!canSend || !job || sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('send_peer_handoff', {
        p_request_id: requestId.current, p_peer: peer, p_consent: agreed, p_trade: trade,
        p_title: (job.service_type || 'Service job').slice(0, 120),
        p_location_label: area.trim().slice(0, 80), p_value_cents: cents, p_fee: fee,
        p_customer_name: job.customer_name ?? '', p_customer_phone: phone.trim(),
        p_customer_address: job.address ?? '',
      });
      if (error) throw new Error(error.message);
      requestId.current = crypto.randomUUID();
      toast('Handoff sent to your peer', 'success');
      setJob(null); setAgreed(false); setPhone(''); setValue('');
      await load();
    } catch (e) {
      toast(describeNetworkError(e instanceof Error ? e.message : ''), 'error');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const join = async () => {
    try {
      await networkApi.setMembership(true, joinPhone);
      await load();
    } catch (e) {
      toast(describeNetworkError(e instanceof Error ? e.message : ''), 'error');
    }
  };

  return (
    <DashboardLayout activeLabel="Peer Network">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-semibold text-text-primary">Peer network</h1>
        <p className="text-sm text-text-secondary">Hand off work to trusted businesses, only after your customer agrees.</p>
        <nav aria-label="Peer network" className="my-4 flex gap-1 overflow-x-auto border-b border-border">
          <span aria-current="page" className="whitespace-nowrap border-b-2 border-accent px-3 py-2 text-sm font-medium text-text-primary">Handoff desk</span>
          {TABS.map(([label, to]) => (
            <Link key={to} to={to} className="focus-ring whitespace-nowrap px-3 py-2 text-sm text-text-secondary">{label}</Link>
          ))}
        </nav>

        {state === 'loading' && <p role="status" className="text-text-secondary">Loading…</p>}
        {state === 'error' && (
          <div role="alert" className={card}>
            <p className="mb-2 text-text-primary">Couldn’t load this page. Try again.</p>
            <Button onClick={() => void load()}>Retry</Button>
          </div>
        )}
        {state === 'ready' && (
          <>
            {!member && (
              <div className={`${card} mb-4 space-y-2`}>
                <p className="text-text-primary">Join the network to choose a peer.</p>
                <Input label="Business contact phone" type="tel" value={joinPhone} onChange={(e) => setJoinPhone(e.target.value)} />
                <Button onClick={() => void join()}>Join network</Button>
              </div>
            )}
            <div className="grid gap-4 lg:grid-cols-3">
              <section className={card}>
                <h2 className="mb-2 font-semibold text-text-primary">1. Pick a job</h2>
                {jobs.length === 0 && <p className="text-sm text-text-secondary">No jobs yet.</p>}
                {jobs.map((j) => (
                  <button key={j.id} type="button" aria-pressed={job?.id === j.id} className={option(job?.id === j.id)} onClick={() => pick(j)}>
                    <span className="block font-medium text-text-primary">{j.service_type || 'Service job'}</span>
                    <span className="block text-sm text-text-secondary">{j.customer_name || 'No customer name'}</span>
                  </button>
                ))}
              </section>
              <section className={card}>
                <h2 className="mb-2 font-semibold text-text-primary">2. Choose a peer</h2>
                {peers.length === 0 && <p className="mb-2 text-sm text-text-secondary">No peers in your service area yet.</p>}
                {peers.map((p) => (
                  <button key={p.peer_id} type="button" aria-pressed={peer === p.peer_id} className={option(peer === p.peer_id)} onClick={() => { setPeer(p.peer_id); setAgreed(false); requestId.current = crypto.randomUUID(); }}>
                    <span className="text-text-primary">{p.name}</span>
                  </button>
                ))}
                <h3 className="my-2 text-sm font-semibold text-text-primary">Trade</h3>
                {TRADE_CATEGORY_OPTIONS.map((o) => (
                  <button key={o} type="button" aria-pressed={trade === o} className={option(trade === o)} onClick={() => setTrade(o)}>
                    <span className="text-text-primary">{TRADE_CATEGORY_LABELS[o]}</span>
                  </button>
                ))}
              </section>
              <section className={`${card} space-y-3`}>
                <h2 className="font-semibold text-text-primary">3. Ask the customer</h2>
                <label className="flex gap-2 text-sm text-text-primary">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> Customer agreed
                </label>
                <Input label="Customer phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <Input label="Public area (no address)" value={area} onChange={(e) => setArea(e.target.value)} />
                <Input label="Estimated value (USD)" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={valueOk ? undefined : 'Enter a valid amount.'} />
                <label className="block text-sm text-text-primary">
                  Referral fee: {fee}%
                  <input type="range" min={5} max={15} value={fee} onChange={(e) => setFee(Number(e.target.value))} className="w-full accent-accent" />
                </label>
                <Button className="w-full" disabled={!canSend} onClick={() => void send()}>{busy ? 'Sending…' : 'Send handoff'}</Button>
              </section>
            </div>
            <h2 className="mb-2 mt-6 font-semibold text-text-primary">Recent handoffs</h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-bg-secondary">
              {recent.length === 0 ? <p className="p-4 text-sm text-text-secondary">No handoffs yet.</p> : (
                <table className="w-full text-sm text-text-primary">
                  <thead><tr className="text-left text-text-secondary"><th className="p-3">Job</th><th className="p-3">Fee</th><th className="p-3">Value</th><th className="p-3">Status</th></tr></thead>
                  <tbody>
                    {recent.map((h) => (
                      <tr key={h.id} className="border-t border-border">
                        <td className="p-3">{h.title}</td><td className="p-3">{h.referral_fee_pct}%</td>
                        <td className="p-3">{h.estimated_value_cents == null ? '—' : formatMoney(h.estimated_value_cents)}</td>
                        <td className="p-3">{STATUS_LABELS[h.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
