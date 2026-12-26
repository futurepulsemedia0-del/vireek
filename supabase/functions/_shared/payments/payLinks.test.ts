import { describe, expect, it } from 'vitest';
import { PAY_ORIGIN, buildPayLinks } from './payLinks';

const TOKEN = 'a'.repeat(64);

describe('buildPayLinks', () => {
  it('keeps the old addresses while PAY_ORIGIN is unset', () => {
    const links = buildPayLinks({ siteUrl: 'https://vireek.com/' });
    expect(links.pay(TOKEN)).toBe(`https://vireek.com/pay/${TOKEN}`);
    expect(links.canceled(TOKEN)).toBe(`https://vireek.com/pay/${TOKEN}?canceled=1`);
    expect(links.split(TOKEN)).toBe(`https://vireek.com/pay-share/${TOKEN}`);
    expect(links.result('success')).toBe('https://vireek.com/pay-result?status=success');
    expect(buildPayLinks({}).pay(TOKEN)).toBe(`https://vireek.com/pay/${TOKEN}`);
  });

  it('uses the clean addresses on the pay host', () => {
    const links = buildPayLinks({ siteUrl: 'https://vireek.com', payOrigin: `${PAY_ORIGIN}/` });
    expect(links.pay(TOKEN)).toBe(`https://pay.vireek.com/${TOKEN}`);
    expect(links.split(TOKEN)).toBe(`https://pay.vireek.com/share/${TOKEN}`);
    expect(links.result('cancel')).toBe('https://pay.vireek.com/result?status=cancel');
  });

  it('ignores every other PAY_ORIGIN', () => {
    for (const bad of ['http://pay.vireek.com', 'https://pay.vireek.com.evil.io', 'https://pay.evil.io', 'pay.vireek.com', '*']) {
      expect(buildPayLinks({ payOrigin: bad }).pay(TOKEN)).toBe(`https://vireek.com/pay/${TOKEN}`);
    }
  });
});
