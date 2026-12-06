// Homeowner PWA helpers: remember the job being followed, swap in the homeowner manifest, subscribe to web push.
//
// The homeowner has no account. The job's secret link token (/track/:token) is the only credential, so:
//  - it is kept in localStorage only (never in the manifest, never in analytics), expires after REMEMBER_TTL_MS;
//  - push subscription goes through the token-gated RPCs homeowner_push_subscribe / homeowner_push_unsubscribe.

import { supabase } from '@/lib/supabase';

export const HOMEOWNER_MANIFEST_HREF = '/homeowner.webmanifest';
export const REMEMBER_KEY = 'vireek.homeowner.trackedJob';
export const REMEMBER_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export function isTrackingToken(value: unknown): value is string {
  return typeof value === 'string' && UUID_RX.test(value);
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // storage blocked (private mode / policy)
  }
}

export function rememberTrackedJob(token: string, now: number = Date.now(), storage: StorageLike | null = defaultStorage()): void {
  if (!storage || !isTrackingToken(token)) return;
  try {
    storage.setItem(REMEMBER_KEY, JSON.stringify({ token, savedAt: now }));
  } catch {
    /* quota / blocked: the card still works, only "open from home screen" will not resume */
  }
}

export function readRememberedJob(now: number = Date.now(), storage: StorageLike | null = defaultStorage()): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; savedAt?: unknown };
    if (!isTrackingToken(parsed.token) || typeof parsed.savedAt !== 'number') return null;
    if (now - parsed.savedAt > REMEMBER_TTL_MS || parsed.savedAt > now + 60_000) {
      storage.removeItem(REMEMBER_KEY);
      return null;
    }
    return parsed.token;
  } catch {
    return null;
  }
}

export function forgetTrackedJob(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(REMEMBER_KEY);
  } catch {
    /* ignore */
  }
}

/** Points <link rel="manifest"> at the homeowner manifest while the page is mounted. Returns a restore function. */
export function applyHomeownerManifest(doc: Document = document): () => void {
  let link = doc.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const created = !link;
  const previous = link?.getAttribute('href') ?? null;
  if (!link) {
    link = doc.createElement('link');
    link.rel = 'manifest';
    doc.head.appendChild(link);
  }
  link.setAttribute('href', HOMEOWNER_MANIFEST_HREF);
  return () => {
    if (!link) return;
    if (created) link.remove();
    else if (previous !== null) link.setAttribute('href', previous);
  };
}

export function canUseWebPush(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    Boolean(VAPID_PUBLIC_KEY)
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type HomeownerPushResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'not_available' | 'job_closed' | 'too_many_devices' | 'failed' };

/** Must be called from a user gesture (button click): it asks for notification permission. */
export async function subscribeHomeownerPush(token: string): Promise<HomeownerPushResult> {
  if (!isTrackingToken(token)) return { ok: false, reason: 'not_available' };
  if (!canUseWebPush()) return { ok: false, reason: 'unsupported' };
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: 'denied' };

    const registration =
      (await navigator.serviceWorker.getRegistration('/sw.js')) ?? (await navigator.serviceWorker.register('/sw.js'));
    await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY as string),
      }));

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return { ok: false, reason: 'failed' };

    const { data, error } = await supabase.rpc('homeowner_push_subscribe', {
      p_token: token,
      p_endpoint: json.endpoint,
      p_p256dh: json.keys.p256dh,
      p_auth: json.keys.auth,
      p_user_agent: navigator.userAgent.slice(0, 300),
    });
    if (error) return { ok: false, reason: 'failed' };
    const res = data as { ok?: boolean; error?: string } | null;
    if (res?.ok) return { ok: true };
    if (res?.error === 'job_closed') return { ok: false, reason: 'job_closed' };
    if (res?.error === 'too_many_devices') return { ok: false, reason: 'too_many_devices' };
    return { ok: false, reason: 'not_available' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function unsubscribeHomeownerPush(token: string): Promise<void> {
  if (!isTrackingToken(token) || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await supabase.rpc('homeowner_push_unsubscribe', { p_token: token, p_endpoint: subscription.endpoint });
    // The browser subscription is shared with nothing else on this origin for homeowners; staff use their own devices.
  } catch {
    /* best effort */
  }
}
