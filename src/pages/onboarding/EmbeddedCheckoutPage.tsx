/**
 * Branded checkout, /checkout?plan=starter&billing=annual (Swiss layout).
 *
 * Route A: Stripe Embedded Checkout inside our page. It is the SAME create-checkout-session edge function, the SAME price
 * secrets, the SAME verified webhook. This page only shows the plan and order preview and hosts Stripe's payment box.
 * It never changes entitlements: after payment Stripe returns to /onboarding/plan?checkout=success, which waits for the webhook.
 *
 * Off by default: it is reachable only when VITE_EMBEDDED_CHECKOUT=true (see PlanStepPage), otherwise this route redirects.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { Img } from '@/components/ui/Img';
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from '@stripe/react-stripe-js';
import { trackEvent } from '@/lib/analytics';
import { PRICING_PLANS, type BillingCycle } from '@/lib/pricing';
import { getStripe } from '@/lib/stripeLoader';
import { fetchPlanState, savePlanIntent, startPlanCheckout } from '@/lib/planOnboarding/api';
import { PLAN_STEP_PATH } from '@/lib/planOnboarding/intent';
import {
  EMBEDDED_ERROR_COPY,
  buildOrderSummary,
  embeddedCheckoutEnabled,
  parseCheckoutParams,
  type EmbeddedErrorCode,
} from '@/lib/planOnboarding/embedded';
import { startEmbeddedCheckout } from '@/lib/planOnboarding/embeddedApi';
import './embeddedCheckout.css';

const PROMO_RE = /^[A-Za-z0-9_-]{3,40}$/;

type Phase =
  | { s: 'loading' }
  | { s: 'ready'; clientSecret: string; publishableKey: string }
  | { s: 'error'; code: EmbeddedErrorCode };

export function EmbeddedCheckoutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const parsed = useMemo(() => parseCheckoutParams(params), [params]);
  const plan = parsed ? PRICING_PLANS.find((p) => p.id === parsed.plan) ?? null : null;
  const billing: BillingCycle = parsed?.billing ?? 'monthly';

  const [phase, setPhase] = useState<Phase>({ s: 'loading' });
  const [trial, setTrial] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [applying, setApplying] = useState(false);
  const appliedPromo = useRef<string | undefined>(undefined);
  const reqId = useRef(0);
  const startedTracked = useRef(false);
  const alertRef = useRef<HTMLDivElement | null>(null);

  const initialPromo = useRef<string | null>(
    (() => {
      const v = (location.state as { promoCode?: unknown } | null)?.promoCode;
      return typeof v === 'string' && PROMO_RE.test(v.trim()) ? v.trim() : null;
    })(),
  );

  const load = useCallback(
    async (planId: NonNullable<typeof parsed>['plan'], cycle: BillingCycle, promo?: string, keepVisible = false) => {
      const id = ++reqId.current;
      if (!keepVisible) setPhase({ s: 'loading' });
      const res = await startEmbeddedCheckout({ plan: planId, billing: cycle, promoCode: promo });
      if (id !== reqId.current) return; // a newer request replaced this one
      if (res.kind === 'embedded') {
        appliedPromo.current = promo;
        setPhase({ s: 'ready', clientSecret: res.clientSecret, publishableKey: res.publishableKey });
        if (promo) setPromoMsg({ tone: 'ok', text: `${promo.toUpperCase()} applied. The discount shows in the payment box.` });
        if (!startedTracked.current) {
          startedTracked.current = true;
          trackEvent('plan_checkout_started'); // registered without parameters in src/lib/analyticsEvents.ts
        }
        return;
      }
      if (res.kind === 'already_subscribed') {
        navigate(PLAN_STEP_PATH, { replace: true });
        return;
      }
      if (res.code === 'promo_invalid' && promo) {
        setPromoMsg({ tone: 'bad', text: EMBEDDED_ERROR_COPY.promo_invalid });
        appliedPromo.current = undefined;
        initialPromo.current = null;
        if (!keepVisible) await load(planId, cycle, undefined, false); // the page still needs a working form
        return;
      }
      setPhase({ s: 'error', code: res.code });
    },
    [navigate],
  );

  // Start (or restart when the billing period changes). The promo in force is remembered in a ref, never in the URL.
  useEffect(() => {
    if (!parsed || !embeddedCheckoutEnabled()) return;
    const promo = appliedPromo.current ?? initialPromo.current ?? undefined;
    void load(parsed.plan, parsed.billing, promo);
    return () => {
      reqId.current += 1;
    };
  }, [parsed, load]);

  useEffect(() => {
    let live = true;
    fetchPlanState()
      .then((s) => live && setTrial(s.trialEligible && s.policy.trialMode !== 'none'))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (phase.s === 'error') alertRef.current?.focus();
  }, [phase]);

  const stripePromise = useMemo(() => (phase.s === 'ready' ? getStripe(phase.publishableKey) : null), [phase]);

  if (!embeddedCheckoutEnabled() || !parsed || !plan) return <Navigate to={PLAN_STEP_PATH} replace />;

  const summary = buildOrderSummary(plan, billing, trial);
  if (!summary) return <Navigate to={PLAN_STEP_PATH} replace />;
  const hasBoth = plan.monthly !== null && plan.annual !== null;

  const onBilling = (b: BillingCycle) => {
    if (b === billing) return;
    setParams({ plan: parsed.plan, billing: b }, { replace: true });
    void savePlanIntent({ plan: parsed.plan, billing: b, source: 'plan_step' }).catch(() => undefined);
  };

  const onApply = async () => {
    const code = promoInput.trim();
    if (!code) return setPromoMsg({ tone: 'bad', text: 'Enter a promo code.' });
    if (!PROMO_RE.test(code)) return setPromoMsg({ tone: 'bad', text: EMBEDDED_ERROR_COPY.promo_invalid });
    setApplying(true);
    setPromoMsg(null);
    await load(parsed.plan, billing, code, true);
    setApplying(false);
  };

  const openHostedPage = async () => {
    const res = await startPlanCheckout({ plan: parsed.plan, billing });
    if (res.kind === 'redirect') window.location.assign(res.url);
    else if (res.kind === 'already_subscribed') navigate(PLAN_STEP_PATH, { replace: true });
    else setPhase({ s: 'error', code: res.code });
  };

  const priceUnit = summary.renewalUnit === 'year' ? 'year' : 'month';

  return (
    <div className="vck">
      <div className="vck-page">
        <header className="vck-head">
          <Link to="/" className="vck-brand" aria-label="Vireek home">
            {/* eslint-disable-next-line jsx-a11y/alt-text -- decorative: the link already has aria-label="Vireek home" */}
            <Img src="/brand/vireek-tile.svg" decorative width={36} height={36} priority />
            Vireek
          </Link>
          <div className="vck-sec">
            <Icon icon={Lock} size="sm" />
            <span>Secure checkout<span className="vck-by"> · Powered by Stripe</span></span>
          </div>
        </header>
        <Link to={PLAN_STEP_PATH} className="vck-back">← Back to plans</Link>
        <h1>Subscribe to {plan.name}</h1>

        <section className="vck-row" aria-labelledby="vck-h-plan">
          <h2 className="vck-lab" id="vck-h-plan"><b aria-hidden="true">01</b>Plan</h2>
          <div className="vck-c">
            {hasBoth && (
              <div className="vck-seg" role="group" aria-label="Billing period">
                <button type="button" aria-pressed={billing === 'monthly'} onClick={() => onBilling('monthly')}>Monthly</button>
                <button type="button" aria-pressed={billing === 'annual'} onClick={() => onBilling('annual')}>Yearly</button>
              </div>
            )}
            <div className="vck-plan">
              <span>{plan.name}<small> · {summary.cycleLabel}</small></span>
              <span className="vck-pr">{summary.renewalAmount} / {priceUnit}</span>
            </div>
            <p className="vck-blurb">{plan.tagline}</p>
            <ul className="vck-ben">{plan.features.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        </section>

        <section className="vck-row" aria-labelledby="vck-h-order">
          <h2 className="vck-lab" id="vck-h-order"><b aria-hidden="true">02</b>Order</h2>
          <div className="vck-c">
            <label className="vck-f" htmlFor="vck-promo"><span>Promo code</span></label>
            <div className="vck-pr2">
              <input
                id="vck-promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} autoComplete="off" autoCapitalize="characters"
                spellCheck={false} aria-describedby="vck-promo-msg"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void onApply(); } }}
              />
              <button type="button" onClick={() => void onApply()} disabled={applying}>{applying ? 'Applying…' : 'Apply'}</button>
            </div>
            <p id="vck-promo-msg" className={`vck-msg ${promoMsg?.tone ?? ''}`} role={promoMsg?.tone === 'bad' ? 'alert' : 'status'}>{promoMsg?.text ?? ''}</p>
            <dl className="vck-sum">
              <div><dt>{plan.name} · {summary.cycleLabel}</dt><dd>{summary.renewalAmount}</dd></div>
              {summary.trialDays !== null && <div><dt>{summary.trialDays}-day free trial</dt><dd>−{summary.renewalAmount}</dd></div>}
              <div className="vck-t"><dt>Total today</dt><dd>{summary.dueToday}</dd></div>
            </dl>
            {summary.afterTrialLine && <p className="vck-sub">{summary.afterTrialLine}</p>}
            {summary.perMonthNote && <p className="vck-sub">{summary.perMonthNote}</p>}
            {summary.yearlySavings && <p className="vck-sub">{summary.yearlySavings}</p>}
            <p className="vck-fine">Any promo discount and sales tax are confirmed in the payment box below, and that total is what you are charged.</p>
          </div>
        </section>

        <section className="vck-row" aria-labelledby="vck-h-pay" style={{ borderBottom: 0 }}>
          <h2 className="vck-lab" id="vck-h-pay"><b aria-hidden="true">03</b>Payment</h2>
          <div className="vck-c">
            {phase.s === 'error' ? (
              <div className="vck-alert" role="alert" tabIndex={-1} ref={alertRef}>
                <p>{EMBEDDED_ERROR_COPY[phase.code]}</p>
                <div className="vck-actions">
                  <button type="button" className="vck-btn main" onClick={() => void load(parsed.plan, billing, appliedPromo.current)}>Try again</button>
                  <button type="button" className="vck-btn" onClick={() => void openHostedPage()}>Use Stripe’s secure page</button>
                  <Link to={PLAN_STEP_PATH} className="vck-btn">Back to plans</Link>
                </div>
              </div>
            ) : phase.s === 'ready' && stripePromise ? (
              <div className="vck-embed" aria-busy={applying}>
                <EmbeddedCheckoutProvider key={phase.clientSecret} stripe={stripePromise} options={{ fetchClientSecret: async () => phase.clientSecret }}>
                  <EmbeddedCheckout />
                </EmbeddedCheckoutProvider>
              </div>
            ) : (
              <div className="vck-embed"><p className="vck-wait" role="status">Loading the secure payment form…</p></div>
            )}
            <p className="vck-fine">Payments are encrypted and processed by Stripe. Vireek never sees your card number.</p>
          </div>
        </section>
      </div>
    </div>
  );
}

export default EmbeddedCheckoutPage;
