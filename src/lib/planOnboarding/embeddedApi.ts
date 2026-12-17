// src/lib/planOnboarding/embeddedApi.ts
// Network side of the embedded checkout: the SAME create-checkout-session edge function, with ui: 'embedded'.
// Nothing here grants anything. Plan, trial and payment state still change only in the verified Stripe webhook.

import { supabase } from '@/lib/supabase';
import type { BillingCycle } from '@/lib/pricing';
import { invalidatePlanState } from './api';
import { parseEmbeddedBody, type EmbeddedResult, type PurchasablePlanId } from './embedded';

async function readInvokeBody(error: unknown): Promise<unknown> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try {
      return await (ctx as Response).clone().json();
    } catch {
      return null;
    }
  }
  return null;
}

export async function startEmbeddedCheckout(args: { plan: PurchasablePlanId; billing: BillingCycle; promoCode?: string }): Promise<EmbeddedResult> {
  const promo = args.promoCode?.trim();
  const { data, error } = await supabase.functions.invoke('create-checkout-session', {
    body: { planId: args.plan, billing: args.billing, source: 'onboarding', ui: 'embedded', ...(promo ? { promoCode: promo } : {}) },
  });
  invalidatePlanState();
  if (error) {
    const body = await readInvokeBody(error);
    console.error('[embedded-checkout] create-checkout-session failed', body ?? error);
    return parseEmbeddedBody(body);
  }
  return parseEmbeddedBody(data);
}
