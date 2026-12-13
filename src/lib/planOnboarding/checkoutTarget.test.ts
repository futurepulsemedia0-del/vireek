import { describe, expect, it } from 'vitest';
import { STRIPE_CHECKOUT_LINKS, getPlanHref, isExternalLink, type PlanId } from '@/lib/pricing';
import { buildCheckoutPath } from './embedded';
import { buildSignupPath } from './intent';
import { resolvePlanTarget } from './checkoutTarget';

const PAID: PlanId[] = ['starter', 'professional', 'business'];

describe('flag OFF: identical to the existing behaviour', () => {
  it('matches getPlanHref / isExternalLink for every plan, cycle and signed-in state', () => {
    for (const id of ['free', 'starter', 'professional', 'business', 'enterprise'] as PlanId[])
      for (const b of ['monthly', 'annual'] as const)
        for (const uid of [undefined, null, 'user-1'])
          expect(resolvePlanTarget(id, b, uid, false)).toEqual({ href: getPlanHref(id, b, uid), external: isExternalLink(id) });
  });
  it('still points paid plans at the Stripe Payment Links', () => {
    expect(resolvePlanTarget('starter', 'annual', undefined, false).href).toBe(STRIPE_CHECKOUT_LINKS.starter!.annual);
  });
});

describe('flag ON: everything stays on our own domain', () => {
  it('signed-out visitors go to sign-up with the plan carried along', () => {
    for (const id of PAID) for (const b of ['monthly', 'annual'] as const) {
      const t = resolvePlanTarget(id, b, null, true);
      expect(t).toEqual({ href: buildSignupPath(id, b), external: false });
      expect(t.href.startsWith('/')).toBe(true);
    }
  });
  it('signed-in users go straight to the branded checkout', () => {
    for (const id of PAID) for (const b of ['monthly', 'annual'] as const)
      expect(resolvePlanTarget(id, b, 'user-1', true)).toEqual({ href: buildCheckoutPath(id as 'starter', b), external: false });
  });
  it('never emits a stripe.com link and never puts the user id in the URL', () => {
    for (const id of PAID) for (const uid of [null, 'user-1']) {
      const h = resolvePlanTarget(id, 'annual', uid, true).href;
      expect(h).not.toMatch(/stripe\.com|client_reference_id|user-1/);
    }
  });
  it('free and enterprise are untouched', () => {
    expect(resolvePlanTarget('free', 'monthly', 'u', true)).toEqual({ href: '/login', external: false });
    expect(resolvePlanTarget('enterprise', 'annual', 'u', true)).toEqual({ href: '/enterprise', external: false });
  });
});
