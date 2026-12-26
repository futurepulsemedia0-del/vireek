// src/lib/hostHandoff.ts
// Everything that has to be true before a browser may leave vireek.com for app.vireek.com.
// Browser storage does not cross origins, so changes that were never sent to the server would be stranded.

import { APEX_HOLD_COOKIE } from '@/lib/hosts';

/** IndexedDB queues: [database, object stores that hold unsent work]. Caches (jobs, briefs, drafts) are not listed. */
export const IDB_QUEUES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['vireek-field', ['outbox', 'pings']],
  ['vireek-voice-log', ['rec', 'approvals']],
  ['vireek-photo-provenance', ['queue']],
];

/** Set on /app-move when the person chooses to leave unsent work behind on this device. */
export const MOVE_ANYWAY_KEY = 'vk_move_anyway';

const length = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

/** Unsent entries in the localStorage queues (time clock, truck stock, lone-worker safety). Throws if unreadable. */
export function countStorageQueues(storage: Pick<Storage, 'length' | 'key' | 'getItem'>): number {
  let total = 0;
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key) continue;
    const isClock = key.startsWith('vireek.timeclock.queue.v1:');
    const isList = key === 'vireek.safety.queue.v1' || (key.startsWith('vk:truck-stock:v1:') && key.endsWith(':queue'));
    if (!isClock && !isList) continue;
    let value: unknown;
    try {
      value = JSON.parse(storage.getItem(key) ?? 'null');
    } catch {
      continue; // the owning module also treats a corrupt queue as empty
    }
    if (isList) total += length(value);
    else {
      const q = value as { pending?: unknown; rejected?: unknown } | null;
      total += length(q?.pending) + length(q?.rejected);
    }
  }
  return total;
}

/** Counts records without ever creating or upgrading a database that another module owns. */
function countDatabase(name: string, stores: readonly string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name);
    let missing = false;
    open.onupgradeneeded = () => {
      missing = true;
      open.transaction?.abort(); // it did not exist: leave no empty database behind
    };
    open.onerror = () => (missing ? resolve(0) : reject(open.error ?? new Error('indexeddb_unavailable')));
    open.onblocked = () => reject(new Error('indexeddb_blocked'));
    open.onsuccess = () => {
      const db = open.result;
      const present = stores.filter((s) => db.objectStoreNames.contains(s));
      if (present.length === 0) {
        db.close();
        resolve(0);
        return;
      }
      const tx = db.transaction(present, 'readonly');
      const requests = present.map((s) => tx.objectStore(s).count());
      tx.oncomplete = () => {
        db.close();
        resolve(requests.reduce((sum, r) => sum + r.result, 0));
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('indexeddb_error'));
      };
    };
  });
}

/** Number of unsent changes on this origin, or null when it cannot be determined (treated as "do not move"). */
export async function countPendingChanges(timeoutMs = 2500): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async (): Promise<number> => {
    let total = countStorageQueues(window.localStorage);
    if (typeof indexedDB !== 'undefined') {
      for (const [name, stores] of IDB_QUEUES) total += await countDatabase(name, stores);
    }
    return total;
  };
  try {
    return await Promise.race([
      work(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Host-only, not a credential: it only tells the Worker not to redirect this browser yet. */
export function setApexHold(on: boolean): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${APEX_HOLD_COOKIE}=${on ? '1' : ''}; Path=/; Max-Age=${on ? 604800 : 0}; SameSite=Lax${secure}`;
}

export function movedAnyway(): boolean {
  try {
    return window.localStorage.getItem(MOVE_ANYWAY_KEY) === '1';
  } catch {
    return false;
  }
}

/** Keeps the hold cookie in step with the queues. Returns the pending count that was seen. */
export async function syncApexHold(): Promise<number | null> {
  const pending = await countPendingChanges();
  if (pending !== null) setApexHold(pending > 0 && !movedAnyway());
  return pending;
}

const AUTH_STEPS = ['/login', '/signup', '/forgot-password', '/mfa', '/legal/accept', '/verify-email'];
/** Public pages on vireek.com that only work with a session on vireek.com (voting, certificate, talent profile). */
const INTERACTIVE_PUBLIC = /^\/(?:talent(?:\/[A-Za-z0-9/_-]*)?|roadmap|integrations|academy\/certificate)$/;

/**
 * True when a sign-in step must stay on vireek.com because the person is in the middle of one of those public pages.
 * Returns the page to come back to, so the caller can remember it.
 */
export function apexAuthReturnPath(pathname: string, from: unknown, pending: string | null): string | null {
  if (!AUTH_STEPS.includes(pathname)) return null;
  if (typeof from === 'string' && INTERACTIVE_PUBLIC.test(from)) return from;
  return pending && INTERACTIVE_PUBLIC.test(pending) ? pending : null;
}
