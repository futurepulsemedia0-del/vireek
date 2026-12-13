import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PRICING_PLANS } from '@/lib/pricing';
import { TRIAL_DAYS } from '@/lib/planOnboarding/trial';

const start = vi.fn();
const fetchState = vi.fn();
const hosted = vi.fn();
const saveIntent = vi.fn();
const track = vi.fn();

vi.mock('@/lib/planOnboarding/embeddedApi', () => ({ startEmbeddedCheckout: (...a: unknown[]) => start(...a) }));
vi.mock('@/lib/planOnboarding/api', () => ({
  fetchPlanState: (...a: unknown[]) => fetchState(...a),
  savePlanIntent: (...a: unknown[]) => saveIntent(...a),
  startPlanCheckout: (...a: unknown[]) => hosted(...a),
}));
vi.mock('@/lib/analytics', () => ({ trackEvent: (...a: unknown[]) => track(...a) }));
vi.mock('@/lib/stripeLoader', () => ({ getStripe: () => Promise.resolve({}) }));
vi.mock('@stripe/react-stripe-js', () => ({
  EmbeddedCheckoutProvider: ({ children }: { children: ReactNode }) => <div data-testid="stripe-provider">{children}</div>,
  EmbeddedCheckout: () => <div data-testid="stripe-embed" />,
}));

import { EmbeddedCheckoutPage } from './EmbeddedCheckoutPage';

const OK = { kind: 'embedded', clientSecret: 'cs_test_a_secret_b', publishableKey: 'pk_test_abc' } as const;
const starter = PRICING_PLANS.find((p) => p.id === 'starter')!;

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname}{l.search}</div>;
}
function renderAt(url: string, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: url.split('?')[0], search: url.includes('?') ? `?${url.split('?')[1]}` : '', state }]}>
      <Routes>
        <Route path="/checkout" element={<><EmbeddedCheckoutPage /><Where /></>} />
        <Route path="/onboarding/plan" element={<div data-testid="plan-step">plan step</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubEnv('VITE_EMBEDDED_CHECKOUT', 'true');
  start.mockReset().mockResolvedValue(OK);
  fetchState.mockReset().mockResolvedValue({ trialEligible: false, policy: { trialMode: 'none' } });
  hosted.mockReset();
  saveIntent.mockReset().mockResolvedValue(undefined);
  track.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('<EmbeddedCheckoutPage>', () => {
  it('sends everyone to the plan step when the rollout flag is off', () => {
    vi.stubEnv('VITE_EMBEDDED_CHECKOUT', 'false');
    renderAt('/checkout?plan=starter&billing=annual');
    expect(screen.getByTestId('plan-step')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it.each(['/checkout', '/checkout?plan=enterprise', '/checkout?plan=free', '/checkout?plan=nope'])('redirects %s to the plan step', (url) => {
    renderAt(url);
    expect(screen.getByTestId('plan-step')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('shows the real plan data (never hard-coded) and mounts the Stripe form', async () => {
    renderAt('/checkout?plan=starter&billing=annual');
    expect(screen.getByRole('heading', { level: 1, name: 'Subscribe to Starter' })).toBeInTheDocument();
    expect(screen.getAllByText(`$${starter.annual}`).length).toBeGreaterThan(0);
    for (const f of starter.features) expect(screen.getByText(f)).toBeInTheDocument();
    expect(await screen.findByTestId('stripe-embed')).toBeInTheDocument();
    expect(start).toHaveBeenCalledWith({ plan: 'starter', billing: 'annual', promoCode: undefined });
    expect(track).toHaveBeenCalledWith('plan_checkout_started');
  });

  it('exposes three labelled sections for assistive tech', async () => {
    renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    for (const name of [/Plan/, /Order/, /Payment/]) expect(screen.getByRole('region', { name })).toBeInTheDocument();
  });

  it('switching to yearly restarts checkout with the new period and updates the URL', async () => {
    renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    await waitFor(() => expect(start).toHaveBeenLastCalledWith({ plan: 'starter', billing: 'annual', promoCode: undefined }));
    expect(screen.getByTestId('where')).toHaveTextContent('billing=annual');
    expect(saveIntent).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Yearly' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('applies a valid promo code and keeps the payment form on screen', async () => {
    renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'spring10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(start).toHaveBeenLastCalledWith({ plan: 'starter', billing: 'monthly', promoCode: 'spring10' }));
    expect(await screen.findByText(/SPRING10 applied/)).toBeInTheDocument();
    expect(screen.getByTestId('stripe-embed')).toBeInTheDocument();
  });

  it('an invalid promo is announced as an error and the form keeps working', async () => {
    renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    start.mockResolvedValueOnce({ kind: 'error', code: 'promo_invalid' });
    fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'WRONG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/isn’t valid/);
    expect(screen.getByTestId('stripe-embed')).toBeInTheDocument();
  });

  it('rejects a malformed promo locally without calling the server', async () => {
    renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    start.mockClear();
    fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'a b!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('uses a promo handed over by the plan step (router state, not the URL)', async () => {
    renderAt('/checkout?plan=starter&billing=monthly', { promoCode: 'WELCOME' });
    await screen.findByTestId('stripe-embed');
    expect(start).toHaveBeenCalledWith({ plan: 'starter', billing: 'monthly', promoCode: 'WELCOME' });
    expect(screen.getByTestId('where')).not.toHaveTextContent('WELCOME');
  });

  it('an unusable promo from the plan step falls back to a working form with no promo', async () => {
    start.mockResolvedValueOnce({ kind: 'error', code: 'promo_invalid' }).mockResolvedValue(OK);
    renderAt('/checkout?plan=starter&billing=monthly', { promoCode: 'STALE' });
    expect(await screen.findByTestId('stripe-embed')).toBeInTheDocument();
    expect(start).toHaveBeenLastCalledWith({ plan: 'starter', billing: 'monthly', promoCode: undefined });
  });

  it('shows $0 today and the day count when the account is trial-eligible', async () => {
    fetchState.mockResolvedValue({ trialEligible: true, policy: { trialMode: 'card_required' } });
    renderAt('/checkout?plan=starter&billing=monthly');
    expect(await screen.findByText(new RegExp(`${TRIAL_DAYS}-day free trial`, 'i'), { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByText('Total today').nextSibling).toHaveTextContent('$0');
  });

  it('a failure shows an announced error with retry, Stripe fallback and a way back', async () => {
    start.mockResolvedValue({ kind: 'error', code: 'unavailable' });
    renderAt('/checkout?plan=starter&billing=monthly');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/couldn’t load the payment form/);
    expect(alert).toHaveFocus(); // moved there so screen readers announce it
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use Stripe’s secure page' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Back to plans/ }).length).toBeGreaterThan(0);
    start.mockResolvedValue(OK);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('stripe-embed')).toBeInTheDocument();
  });

  it('the Stripe-page fallback uses the existing hosted checkout', async () => {
    start.mockResolvedValue({ kind: 'error', code: 'not_configured' });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    hosted.mockResolvedValue({ kind: 'redirect', url: 'https://checkout.stripe.com/c/pay/x' });
    renderAt('/checkout?plan=starter&billing=monthly');
    fireEvent.click(await screen.findByRole('button', { name: 'Use Stripe’s secure page' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/x'));
    vi.unstubAllGlobals();
  });

  it('an already-subscribed account is sent back to the plan step', async () => {
    start.mockResolvedValue({ kind: 'already_subscribed' });
    renderAt('/checkout?plan=starter&billing=monthly');
    expect(await screen.findByTestId('plan-step')).toBeInTheDocument();
  });

  it('never prints a client secret anywhere in the page text', async () => {
    const { container } = renderAt('/checkout?plan=starter&billing=monthly');
    await screen.findByTestId('stripe-embed');
    expect(container.textContent).not.toMatch(/cs_(test|live)_|pk_(test|live)_|sk_(test|live)_/);
  });
});
