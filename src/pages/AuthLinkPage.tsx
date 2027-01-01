import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { supabase } from '@/lib/supabase';
import { authHomePath } from '@/lib/partnersHost';
import { registerTrustedDevice } from '@/lib/deviceTrust';
import './authLink.css';

const KEY = 'vk-auth-link';

export function parseAuthLink(hash: string): { tokenHash: string; code: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const tokenHash = p.get('th') ?? '';
  const code = p.get('otp') ?? '';
  return /^[a-f0-9]{32,}$/i.test(tokenHash) && /^\d{6,10}$/.test(code) ? { tokenHash, code } : null;
}

/** Reads the link once, keeps it for refreshes in this tab, and removes the code from the address bar. */
function takeLink() {
  const fromUrl = parseAuthLink(window.location.hash);
  try {
    if (fromUrl) sessionStorage.setItem(KEY, window.location.hash);
  } catch { /* storage blocked: the link still works until refresh */ }
  if (fromUrl) {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    return fromUrl;
  }
  try {
    return parseAuthLink(sessionStorage.getItem(KEY) ?? '');
  } catch {
    return null;
  }
}

type View = 'loading' | 'code' | 'expired' | 'offline';

const art = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const LockArt = (
  <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" {...art}>
    <path d="M21 28v-9c0-7 5-12 11-12s11 5 11 12v9" />
    <path d="M13 29c12-1 26-1 38 0v12c-12 1-26 1-38 0z" />
    <path d="M9 45c15-1 31-1 46 0v12c-15 1-31 1-46 0z" />
    <path d="M19 49v4m-2-2h4M32 49v4m-2-2h4M45 49v4m-2-2h4" />
  </svg>
);

const HourglassArt = (
  <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" {...art}>
    <path d="M17 7c10-1 20-1 30 0M17 57c10 1 20 1 30 0" />
    <path d="M20 8c0 13 10 18 10 24S20 43 20 56M44 8c0 13-10 18-10 24s10 11 10 24" />
    <path d="M26 20h12M25 52l7-6 7 6" />
  </svg>
);

export function AuthLinkPage() {
  const navigate = useNavigate();
  const [link] = useState(takeLink);
  const [view, setView] = useState<View>(link ? 'loading' : 'expired');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const check = useCallback(async () => {
    if (!link) return;
    setView('loading');
    const { data, error } = await supabase.rpc('auth_link_seconds_left', { p_token_hash: link.tokenHash });
    if (error) return setView('offline');
    const left = Number(data) || 0;
    setSecondsLeft(left);
    setView(left > 0 ? 'code' : 'expired');
  }, [link]);

  useEffect(() => { void check(); }, [check]);

  // Switches to the expired screen while the page is open, including after the device sleeps.
  useEffect(() => {
    if (view !== 'code') return;
    const end = Date.now() + secondsLeft * 1000;
    const id = window.setInterval(() => { if (Date.now() >= end) setView('expired'); }, 1000);
    return () => window.clearInterval(id);
  }, [view, secondsLeft]);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.code);
      setCopied(true);
      setNote('Copied');
    } catch {
      setNote('Select the code and copy it.');
    }
  };

  const signInHere = async () => {
    if (!link) return;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: 'email' });
    setBusy(false);
    if (error) return setView('expired');
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    registerTrustedDevice().catch(() => {});
    navigate(authHomePath(), { replace: true });
  };

  const screen = (picture: ReactNode, title: string, text: ReactNode, actions: ReactNode) => (
    <>
      {picture}
      <h1>{title}</h1>
      <p>{text}</p>
      {actions}
    </>
  );

  return (
    <main className="vk-link">
      <Link to="/" aria-label="Vireek home" className="vk-link-logo"><Logo size={28} /></Link>
      <section aria-live="polite">
        {view === 'loading' && <span className="vk-link-spin" role="status" aria-label="Loading" />}
        {view === 'code' && link && screen(LockArt, 'Use verification code to continue', 'Enter this verification code where you first tried to sign in. Never share it.', (
          <>
            <output className="vk-link-code" dir="ltr">{link.code}</output>
            <div className="vk-link-actions">
              <button type="button" className="primary" onClick={copy}>{copied ? '✓ ' : '⧉ '}Copy code</button>
              <button type="button" onClick={signInHere} disabled={busy}>{busy ? 'Signing in…' : 'Sign in here instead'}</button>
            </div>
            <small role="status">{note}</small>
          </>
        ))}
        {view === 'expired' && screen(HourglassArt, 'This link has expired', <>If the problem persists, please <Link to="/help">contact support</Link>.</>, (
          <Link to="/login" className="vk-link-button primary">Try again</Link>
        ))}
        {view === 'offline' && screen(HourglassArt, 'We couldn’t check this link', 'Check your connection and try again.', (
          <button type="button" className="primary" onClick={check}>Try again</button>
        ))}
      </section>
    </main>
  );
}
