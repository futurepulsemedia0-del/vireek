import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts, statusRedirectFor } from './hosts';

const on = parseEnabledHosts('status');
const go = (u: string, enabled = on) => statusRedirectFor(new URL(u), enabled);

describe('status host move', () => {
  it('moves both pages and keeps query and hash', () => {
    expect(go('https://vireek.com/status?a=1#x')).toBe('https://status.vireek.com/?a=1#x');
    expect(go('https://www.vireek.com/status/unsubscribe?token=t')).toBe('https://status.vireek.com/unsubscribe?token=t');
  });
  it('never touches the API, other paths, preview, localhost or the new host', () => {
    for (const u of ['https://vireek.com/status/v1/summary', 'https://vireek.com/statuses', 'http://localhost:5173/status',
      'https://x.vercel.app/status', 'https://status.vireek.com/']) expect(go(u)).toBeNull();
  });
  it('is off by default', () => {
    expect(go('https://vireek.com/status', parseEnabledHosts(undefined))).toBeNull();
  });
  it('redirects reads only', () => {
    expect(decideHost(new URL('https://vireek.com/status'), 'GET', on).action).toBe('redirect');
    for (const m of ['POST', 'OPTIONS', 'DELETE']) {
      expect(decideHost(new URL('https://vireek.com/status'), m, on)).toEqual({ action: 'default' });
    }
  });
});
