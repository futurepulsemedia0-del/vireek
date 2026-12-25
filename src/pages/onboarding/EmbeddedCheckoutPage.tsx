/**
 * Branded checkout, /checkout?plan=starter&billing=annual (order summary + payment card).
 *
 * Route A: Stripe Embedded Checkout inside our page. It is the SAME create-checkout-session edge function, the SAME price
 * secrets, the SAME verified webhook. This page only shows the plan and order preview and hosts Stripe's payment box.
 * It never changes entitlements: after payment Stripe returns to /onboarding/plan?checkout=success, which waits for the webhook.
 *
 * Off by default: it is reachable only when VITE_EMBEDDED_CHECKOUT=true (see PlanStepPage), otherwise this route redirects.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, Lock } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { Logo } from '@/components/brand/Logo';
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
  type PurchasablePlanId,
} from '@/lib/planOnboarding/embedded';
import { startEmbeddedCheckout } from '@/lib/planOnboarding/embeddedApi';
import './embeddedCheckout.css';
import './checkoutRefresh.css';
import { DueTimeline, PlanPicker } from './CheckoutParts';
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
  const [trial, setTrial] = useState<boolean | null>(null); // null = not known yet
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [applying, setApplying] = useState(false);
  const [discounted, setDiscounted] = useState(false);
  const [opening, setOpening] = useState(false);
  const applyingRef = useRef(false);
  const [summaryOpen, setSummaryOpen] = useState(false); // small screens only; CSS keeps it open on desktop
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

  // A code carried over from the plan page is shown in the field, so it is visible and editable here.
  useEffect(() => {
    if (initialPromo.current) setPromoInput(initialPromo.current);
  }, []);

  const load = useCallback(
    async (planId: NonNullable<typeof parsed>['plan'], cycle: BillingCycle, promo?: string, keepVisible = false) => {
      const id = ++reqId.current;
      if (!keepVisible) setPhase({ s: 'loading' });
      const res = await startEmbeddedCheckout({ plan: planId, billing: cycle, promoCode: promo });
      if (id !== reqId.current) return; // a newer request replaced this one
      if (res.kind === 'embedded') {
        appliedPromo.current = promo;
        setDiscounted(!!promo);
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
        if (initialPromo.current === promo) initialPromo.current = null;
        // A code typed over a working form: that session, and any code already on it, stay as they are.
        if (keepVisible) return;
        appliedPromo.current = undefined;
        setDiscounted(false);
        await load(planId, cycle, undefined, false); // the page still needs a working form
        return;
      }
      // A failed Apply must not throw away a payment form that already works.
      if (keepVisible) {
        setPromoMsg({ tone: 'bad', text: EMBEDDED_ERROR_COPY[res.code] });
        setPhase((current) => (current.s === 'ready' ? current : { s: 'error', code: res.code }));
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
      .catch(() => live && setTrial(false));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (phase.s === 'error') alertRef.current?.focus();
  }, [phase]);

  const stripePromise = useMemo(() => (phase.s === 'ready' ? getStripe(phase.publishableKey) : null), [phase]);

  if (!embeddedCheckoutEnabled() || !parsed || !plan) return <Navigate to={PLAN_STEP_PATH} replace />;

  const summary = buildOrderSummary(plan, billing, trial ?? false);
  if (!summary) return <Navigate to={PLAN_STEP_PATH} replace />;
  const hasBoth = plan.monthly !== null && plan.annual !== null;

  const onBilling = (b: BillingCycle) => {
    if (b === billing) return;
    setParams({ plan: parsed.plan, billing: b }, { replace: true });
    void savePlanIntent({ plan: parsed.plan, billing: b, source: 'plan_step' }).catch(() => undefined);
  };
  const onPlan = (next: PurchasablePlanId) => {
    if (next === parsed.plan) return;
    setPromoMsg(null);
    setParams({ plan: next, billing }, { replace: true });
    void savePlanIntent({ plan: next, billing, source: 'plan_step' }).catch(() => undefined);
  };
  const busyApply = applying || phase.s === 'loading';

  const onApply = async () => {
    // The ref blocks a second Enter before React has re-rendered; applying mid-load would orphan that load.
    if (applyingRef.current || phase.s === 'loading') return;
    const code = promoInput.trim();
    if (!code) return setPromoMsg({ tone: 'bad', text: 'Enter a promo code.' });
    if (!PROMO_RE.test(code)) return setPromoMsg({ tone: 'bad', text: EMBEDDED_ERROR_COPY.promo_invalid });
    applyingRef.current = true;
    setApplying(true);
    setPromoMsg(null);
    try {
      await load(parsed.plan, billing, code, true);
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  };

  const openHostedPage = async () => {
    if (opening) return;
    setOpening(true);
    const res = await startPlanCheckout({ plan: parsed.plan, billing, promoCode: appliedPromo.current ?? initialPromo.current ?? '' });
    if (res.kind === 'redirect') return window.location.assign(res.url);
    setOpening(false);
    if (res.kind === 'already_subscribed') navigate(PLAN_STEP_PATH, { replace: true });
    else setPhase({ s: 'error', code: res.code });
  };

  const priceUnit = summary.renewalUnit === 'year' ? 'year' : 'month';
  const yearlySave = plan.monthly !== null && plan.annual !== null ? plan.monthly * 12 - plan.annual : 0;
  const dueToday = trial === null ? '…' : summary.dueToday;
  // A promo error must never hide inside a closed summary.
  const showSummary = summaryOpen || promoMsg?.tone === 'bad';

  return (
    <div className="vck">
      <div className="vck-page">
        <header className="vck-head">
          <Link to="/" className="vck-brand" aria-label="Vireek home">
            <Logo variant="wordmark" size={26} decorative />
          </Link>
          <nav aria-label="Checkout progress">
            <ol className="vck-steps">
              <li><span className="vck-dot" aria-hidden="true"><Check size={14} /></span>Plan<span className="vck-sr"> (done)</span></li>
              <li aria-current="step"><span className="vck-dot" aria-hidden="true">2</span>Payment</li>
              <li><span className="vck-dot" aria-hidden="true">3</span>Done</li>
            </ol>
          </nav>
        </header>
        <Link to={PLAN_STEP_PATH} className="vck-back"><ArrowLeft size={16} className="vck-arrow" aria-hidden="true" />Back to plans</Link>
        <h1>{trial ? `Try ${plan.name} free` : `Subscribe to ${plan.name}`}</h1>

        <div className="vck-grid">
          <div className="vck-card vck-summary">
            <button type="button" className="vck-toggle" aria-expanded={showSummary} aria-controls="vck-summary-body" onClick={() => setSummaryOpen(!showSummary)}>
              <span>{showSummary ? 'Hide order summary' : 'Show order summary'}<ChevronDown size={16} aria-hidden="true" /></span>
              <strong><span className="vck-sr">Due today </span>{dueToday}</strong>
            </button>
            {trial !== null && <p className="vck-terms">{summary.afterTrialLine ?? `Renews at ${summary.renewalAmount} per ${priceUnit}`}</p>}

            <div id="vck-summary-body" className="vck-body" data-open={showSummary}>
              <section className="vck-pad" aria-labelledby="vck-h-plan">
                <h2 id="vck-h-plan">Plan</h2>
                <p className="vck-due" aria-live="polite"><span>Due today</span><strong>{dueToday}</strong></p>
                {hasBoth && (
                  <div className="vck-billing">
                    <div className="vck-seg" role="group" aria-label="Billing period" data-annual={billing === 'annual'}>
                      <button type="button" aria-pressed={billing === 'monthly'} disabled={applying} onClick={() => onBilling('monthly')}>Monthly</button>
                      <button type="button" aria-pressed={billing === 'annual'} disabled={applying} onClick={() => onBilling('annual')}>Yearly</button>
                    </div>
                    {yearlySave > 0 && <span className="vck-badge">Save ${yearlySave.toLocaleString('en-US')} yearly</span>}
                  </div>
                )}
                <PlanPicker value={parsed.plan} billing={billing} disabled={busyApply} onChange={onPlan} />
                {trial !== null && <DueTimeline summary={summary} />}
                <details className="vck-more">
                  <summary>What’s included in {plan.name}</summary>
                  <ul className="vck-ben">
                    {plan.features.map((f) => <li key={f}><Check size={16} aria-hidden="true" /><span>{f}</span></li>)}
                  </ul>
                </details>
              </section>

              <section className="vck-pad vck-order" aria-labelledby="vck-h-order">
                <h2 id="vck-h-order">Order</h2>
                <label className="vck-label" htmlFor="vck-promo">Promo code</label>
                <div className="vck-promo">
                  <input
                    id="vck-promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} autoComplete="off" autoCapitalize="characters"
                    spellCheck={false} aria-describedby="vck-promo-msg"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void onApply(); } }}
                  />
                  <button type="button" className="vck-btn" onClick={() => void onApply()} disabled={busyApply}>{applying ? 'Applying…' : 'Apply'}</button>
                </div>
                <p id="vck-promo-msg" className={`vck-msg ${promoMsg?.tone ?? ''}`} role={promoMsg?.tone === 'bad' ? 'alert' : 'status'}>
                  {promoMsg?.tone === 'ok' && <Check size={14} aria-hidden="true" />}
                  {promoMsg?.text ?? ''}
                </p>
                <dl className="vck-sum">
                  <div><dt>{plan.name} · {summary.cycleLabel}</dt><dd>{summary.renewalAmount}</dd></div>
                  {trial !== null && summary.trialDays !== null && <div><dt>{summary.trialDays}-day free trial</dt><dd>−{summary.renewalAmount}</dd></div>}
                  <div className="vck-total"><dt>Total today</dt><dd>{dueToday}</dd></div>
                </dl>
                {discounted && <p className="vck-note">Shown before your discount.</p>}
                {summary.afterTrialLine && <p className="vck-note">{summary.afterTrialLine}</p>}
                {summary.perMonthNote && <p className="vck-note">{summary.perMonthNote}</p>}
                {summary.yearlySavings && <p className="vck-note">{summary.yearlySavings}</p>}
                <p className="vck-note">Any promo discount and sales tax are confirmed in the payment form, and that total is what you are charged.</p>
              </section>
            </div>
          </div>

          <section className="vck-card vck-pad" aria-labelledby="vck-h-pay">
            <div className="vck-pay-head">
              <h2 id="vck-h-pay">Payment</h2>
              <span className="vck-sec"><Icon icon={Lock} size="sm" />Secure checkout · Powered by Stripe</span>
            </div>
            {phase.s === 'error' ? (
              <div className="vck-alert" role="alert" tabIndex={-1} ref={alertRef}>
                <p>{EMBEDDED_ERROR_COPY[phase.code]}</p>
                <div className="vck-actions">
                  <button type="button" className="vck-btn main" onClick={() => void load(parsed.plan, billing, appliedPromo.current)}>Try again</button>
                  <button type="button" className="vck-btn" disabled={opening} onClick={() => void openHostedPage()}>Use Stripe’s secure page</button>
                  <Link to={PLAN_STEP_PATH} className="vck-btn">Back to plans</Link>
                </div>
              </div>
            ) : (
              <div className="vck-embed" aria-busy={applying || phase.s === 'loading'}>
                <div className="vck-skel">
                  <span className="vck-sr" role="status">{phase.s === 'loading' ? 'Loading the secure payment form…' : ''}</span>
                  {Array.from({ length: 6 }, (_, n) => <i key={n} aria-hidden="true" />)}
                </div>
                {phase.s === 'ready' && stripePromise && (
                  <div className="vck-stripe">
                    <EmbeddedCheckoutProvider key={phase.clientSecret} stripe={stripePromise} options={{ fetchClientSecret: async () => phase.clientSecret }}>
                      <EmbeddedCheckout />
                    </EmbeddedCheckoutProvider>
                  </div>
                )}
              </div>
            )}
            <p className="vck-fine">Payments are encrypted and processed by Stripe. Vireek never sees your card number.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

export default EmbeddedCheckoutPage;
