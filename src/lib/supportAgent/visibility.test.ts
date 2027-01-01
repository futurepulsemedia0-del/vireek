import { describe, expect, it } from 'vitest';
import { isSupportAgentVisible } from './visibility';

describe('isSupportAgentVisible', () => {
  it.each(['/', '/pricing', '/pricing/', '/login', '/help', '/help/reset-password', '/features/sms-text-back', '/developers/cli', '/status'])(
    'shows on %s',
    (path) => expect(isSupportAgentVisible(path)).toBe(true),
  );

  it.each([
    '/dashboard', '/dashboard/support', '/staff/tickets', '/wallboard/abc', '/kiosk', '/onboarding', '/checkout',
    '/pay/abc', '/pay-share/abc', '/portal/abc', '/quote/abc', '/status/unsubscribe', '/blog', '/privacy',
    '/helpful', '/featuresx',
  ])('stays off %s', (path) => expect(isSupportAgentVisible(path)).toBe(false));

  it('shows on every ordinary page of the support host', () => {
    expect(isSupportAgentVisible('/some-article', 'support.vireek.com')).toBe(true);
    expect(isSupportAgentVisible('/pay/abc', 'support.vireek.com')).toBe(false);
  });
});
