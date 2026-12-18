// Google One Tap (Sign in with Google, GIS) helpers.
//
// Flow: GIS shows the account chooser -> returns a Google ID token (JWT) ->
// supabase.auth.signInWithIdToken() verifies it server-side and creates the session.
// The nonce is generated per prompt: Google receives the SHA-256 hash, Supabase receives
// the raw value, so a stolen token cannot be replayed.

export const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

const DISMISS_KEY = 'vireek_gsi_dismissed_at';
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

/** Routes where One Tap may appear, and how long (ms) the visitor must be idle first. */
const IMMEDIATE_ROUTES = new Set(['/login', '/signup']);
const IDLE_ROUTES = new Set(['/', '/pricing']);
export const IDLE_DELAY_MS = 8000;

export type OneTapMode = 'immediate' | 'idle' | 'off';

export function oneTapModeFor(pathname: string): OneTapMode {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (IMMEDIATE_ROUTES.has(p)) return 'immediate';
  if (IDLE_ROUTES.has(p)) return 'idle';
  return 'off';
}

export function isDismissedRecently(now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    const at = raw ? Number(raw) : 0;
    return Number.isFinite(at) && at > 0 && now - at < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function markDismissed(now = Date.now()): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(now));
  } catch {
    // storage unavailable (private mode) — non-fatal
  }
}

export interface OneTapNonce {
  raw: string;
  hashed: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createNonce(): Promise<OneTapNonce> {
  const rnd = new Uint8Array(16);
  crypto.getRandomValues(rnd);
  const raw = toHex(rnd);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: toHex(new Uint8Array(digest)) };
}

// ---- Minimal GIS typings (only what we use) ----
export interface GsiCredentialResponse {
  credential?: string;
}
interface GsiMomentNotification {
  isDismissedMoment?: () => boolean;
  getDismissedReason?: () => string;
}
interface GsiId {
  initialize: (config: Record<string, unknown>) => void;
  prompt: (listener?: (n: GsiMomentNotification) => void) => void;
  cancel: () => void;
}
declare global {
  interface Window {
    google?: { accounts?: { id?: GsiId } };
  }
}

let scriptPromise: Promise<GsiId> | null = null;

export function loadGsi(): Promise<GsiId> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<GsiId>((resolve, reject) => {
    const ready = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error('GIS unavailable'));
    };
    if (window.google?.accounts?.id) return ready();
    const s = document.createElement('script');
    s.src = GSI_SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = ready;
    s.onerror = () => {
      scriptPromise = null; // allow a retry on the next navigation
      reject(new Error('GIS script blocked or offline'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export interface ShowOneTapOptions {
  clientId: string;
  nonce: OneTapNonce;
  onCredential: (idToken: string, rawNonce: string) => void;
  onDismissed: () => void;
}

export async function showOneTap(opts: ShowOneTapOptions): Promise<void> {
  const id = await loadGsi();
  id.initialize({
    client_id: opts.clientId,
    callback: (res: GsiCredentialResponse) => {
      if (res.credential) opts.onCredential(res.credential, opts.nonce.raw);
    },
    nonce: opts.nonce.hashed,
    auto_select: false, // never sign in silently; the person always taps
    cancel_on_tap_outside: false,
    itp_support: true,
    use_fedcm_for_prompt: true,
  });
  id.prompt((n) => {
    // Moment methods are being phased out with FedCM — call defensively.
    try {
      if (n.isDismissedMoment?.() && n.getDismissedReason?.() !== 'credential_returned') opts.onDismissed();
    } catch {
      // ignore
    }
  });
}

export function cancelOneTap(): void {
  try {
    window.google?.accounts?.id?.cancel();
  } catch {
    // ignore
  }
}
