// public/sw.js — receives real Web Push events, shows a system notification.
// A new worker waits until the page asks for it (src/lib/pwa/swUpdate.ts), so an open form is never reloaded mid-work.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Vireek', body: event.data ? event.data.text() : 'You have a new notification.' };
  }

  const title = data.title || 'Vireek';
  const options = {
    body: data.body || '',
    icon: '/web-app-manifest-192x192.png',
    badge: '/icons/monochrome-96.png',
    tag: data.tag || 'vireek-notification',
    renotify: true,
    data: { url: data.url || '/dashboard' },
  };

  event.waitUntil(
    (async () => {
      // Chat: do not buzz when the person is already looking at that conversation.
      if (data.chatChannelId) {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const watching = wins.some((c) => c.visibilityState === 'visible' && c.url.includes('c=' + data.chatChannelId));
        if (watching) return;
      }
      await self.registration.showNotification(title, options);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever open a same-origin path: a push payload must not be able to send the user to another site.
  const rawUrl = (event.notification.data && event.notification.data.url) || '/dashboard';
  let targetUrl = '/dashboard';
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin) targetUrl = parsed.pathname + parsed.search + parsed.hash;
  } catch {
    /* keep the safe default */
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) client.navigate(targetUrl);
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});

// ------------------------------------------------------------------
// Offline app shell + background sync (PWA). Lets a technician open the app with no signal.
// ------------------------------------------------------------------
const VK_CACHE = 'vireek-shell-v4';
const VK_SHELL = '/index.html';
const VK_OFFLINE = '/offline.html';
const VK_NAV_TIMEOUT_MS = 6000;

// Scripts and styles the shell cannot start without.
const shellBundles = (html) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);

async function addQuietly(cache, path) {
  try {
    await cache.add(new Request(path, { cache: 'reload' }));
  } catch {
    /* best effort: one missing file must never stop the worker from installing */
  }
}

async function precache() {
  const cache = await caches.open(VK_CACHE);
  await Promise.all([VK_SHELL, VK_OFFLINE, '/offline.js'].map((path) => addQuietly(cache, path)));
  const shell = await caches.match(VK_SHELL);
  if (shell) await Promise.all(shellBundles(await shell.text()).map((path) => addQuietly(cache, path)));
}

// The shell only when every bundle it needs is cached; otherwise the offline page, never a blank screen.
async function offlineFallback() {
  const shell = await caches.match(VK_SHELL);
  if (shell) {
    const bundles = shellBundles(await shell.clone().text());
    const hits = await Promise.all(bundles.map((path) => caches.match(path)));
    if (hits.every(Boolean)) return shell;
  }
  return (await caches.match(VK_OFFLINE)) || null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().catch(() => undefined));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('vireek-shell-') && k !== VK_CACHE).map((k) => caches.delete(k)))),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, analytics, fonts: never cached here

  // Page navigations: network first (always fresh when online), cached shell when offline or stuck.
  if (req.mode === 'navigate') {
    const network = fetch(req).then((fresh) => {
      if (fresh.ok) {
        const copy = fresh.clone();
        event.waitUntil(caches.open(VK_CACHE).then((c) => c.put(VK_SHELL, copy)));
      }
      return fresh; // redirects (vireek.com -> app.vireek.com) pass straight to the browser
    });
    event.respondWith(
      (async () => {
        let timer;
        const slow = new Promise((resolve) => {
          timer = setTimeout(() => resolve(null), VK_NAV_TIMEOUT_MS);
        });
        try {
          const first = await Promise.race([network, slow]);
          if (first) return first;
          return (await offlineFallback()) || (await network);
        } catch {
          return (await offlineFallback()) || Response.error();
        } finally {
          clearTimeout(timer);
        }
      })(),
    );
    return;
  }

  // Hashed build assets are immutable: cache first, fill on first use.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              event.waitUntil(caches.open(VK_CACHE).then((c) => c.put(req, copy)));
            }
            return res;
          }),
      ),
    );
  }
});

// Background Sync (Chromium): signal is back -> wake any open page so it flushes the outbox.
self.addEventListener('sync', (event) => {
  if (event.tag !== 'vireek-sync') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      list.forEach((client) => client.postMessage({ type: 'vireek-sync' }));
    }),
  );
});
