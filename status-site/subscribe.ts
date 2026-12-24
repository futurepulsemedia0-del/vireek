import { t } from './i18n';

const BASE = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

const post = (path: string, body: unknown) =>
  fetch(`${BASE}${path}`, {
    method: 'POST',
    credentials: 'omit',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}`, Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });

const msg = document.getElementById('msg')!;
const form = document.querySelector('form')!;
const button = form.querySelector('button')!;
const token = new URLSearchParams(location.search).get('token');
const unsubscribing = form.id === 'unsubscribe';

if (unsubscribing && !token) {
  form.hidden = true;
  msg.textContent = t('badLink');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  button.disabled = true;
  msg.textContent = '…';
  try {
    if (unsubscribing) {
      const res = await post('/functions/v1/unsubscribe-status-updates', { token });
      const out = (await res.json()) as { success?: boolean };
      if (!res.ok || !out.success) throw new Error('failed');
      msg.textContent = t('unsubscribed');
    } else {
      const email = new FormData(form).get('email')!.toString().trim().toLowerCase();
      const res = await post('/rest/v1/status_subscribers', { email });
      // 409 means the address is already on the list; same answer, so nothing is revealed.
      if (!res.ok && res.status !== 409) throw new Error('failed');
      msg.textContent = t('subscribed');
    }
    form.hidden = true;
  } catch {
    msg.textContent = t('failed');
    button.disabled = false;
  }
});
