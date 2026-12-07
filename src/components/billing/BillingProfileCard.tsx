import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Receipt } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import {
  addTaxId,
  fetchBillingProfile,
  removeTaxId,
  saveBillingPreferences,
  type BillingProfileState,
} from '@/lib/billingProfileApi';

const selectCls = 'focus-ring mt-1 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const STATUS_LABEL: Record<string, string> = { verified: 'Verified', pending: 'Verifying', unverified: 'Could not be verified', unavailable: 'Not checked' };

/**
 * Billing profile for the account owner: subscription currency, invoice language and B2B tax IDs.
 * Renders nothing for team members (the function is owner-only) and while the function is not deployed.
 * Tax is always calculated by Stripe Tax; this card never shows or implies a tax rate.
 */
export function BillingProfileCard() {
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const [state, setState] = useState<BillingProfileState | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taxType, setTaxType] = useState('');
  const [taxValue, setTaxValue] = useState('');

  const load = useCallback(async () => {
    try {
      setState(await fetchBillingProfile());
    } catch (e) {
      // Not the owner, or not deployed yet: stay out of the way instead of showing an error on the main billing page.
      void e;
      setHidden(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<BillingProfileState>, ok: string) => {
    setBusy(true);
    try {
      setState(await fn());
      toast(ok, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (hidden || !state) return null;

  const multi = state.offeredCurrencies.length > 1;
  const current = state.lockedCurrency ?? state.preferredCurrency ?? 'usd';

  return (
    <section className="mb-8 rounded-xl border border-border bg-bg-secondary p-6" aria-labelledby="billing-profile-title">
      <div className="flex items-center gap-2">
        <Receipt size={18} className="text-accent" aria-hidden="true" />
        <h2 id="billing-profile-title" className="text-lg font-semibold text-text-primary">Billing details</h2>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="bp-currency" className="text-xs font-medium text-text-secondary">Subscription currency</label>
          <select
            id="bp-currency"
            className={selectCls}
            value={current}
            disabled={busy || !multi || state.lockedCurrency !== null}
            onChange={(e) => void run(() => saveBillingPreferences({ currency: e.target.value }), 'Currency saved.')}
          >
            {(state.offeredCurrencies.includes(current) ? state.offeredCurrencies : [current, ...state.offeredCurrencies]).map((c) => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-text-secondary">
            {state.lockedCurrency
              ? `Your account is billed in ${state.lockedCurrency.toUpperCase()}. To change it, contact support.`
              : multi
                ? 'Used for your next checkout. Once you subscribe, your account stays in that currency.'
                : 'Only US dollars are offered right now.'}
          </p>
        </div>
        <div>
          <label htmlFor="bp-language" className="text-xs font-medium text-text-secondary">Invoice language</label>
          <button
            id="bp-language"
            type="button"
            disabled={busy}
            onClick={() => void run(() => saveBillingPreferences({ language: i18n.language }), 'Invoice language saved.')}
            className="focus-ring mt-1 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-left text-sm text-text-primary hover:border-accent/40"
          >
            Use my app language for invoices and receipts{state.invoiceLocale ? ` (now: ${state.invoiceLocale})` : ''}
          </button>
          <p className="mt-1 text-xs text-text-secondary">Languages Stripe cannot render are left on its default.</p>
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-text-primary">Business tax ID</h3>
        <p className="mt-1 text-xs text-text-secondary">
          Optional. Add your VAT, GST or similar ID if you are buying for a business. It appears on your invoices; tax is calculated by Stripe Tax
          {state.automaticTaxEnabled ? '' : ' once automatic tax is switched on for this account'}.
        </p>

        {state.taxIds.length > 0 && (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {state.taxIds.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="text-text-primary">{state.taxIdTypes.find((o) => o.type === t.type)?.label ?? t.type}: <span className="font-mono">{t.value}</span></span>
                <span className="flex items-center gap-3 text-xs text-text-secondary">
                  {STATUS_LABEL[t.status] ?? t.status}
                  <Button size="xs" variant="ghost" disabled={busy} onClick={() => void run(() => removeTaxId(t.id), 'Tax ID removed.')}>Remove</Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {state.taxIds.length < state.maxTaxIds && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="bp-tax-type" className="text-xs font-medium text-text-secondary">Type</label>
              <select id="bp-tax-type" className={selectCls} value={taxType} onChange={(e) => setTaxType(e.target.value)}>
                <option value="">Select…</option>
                {state.taxIdTypes.map((o) => <option key={o.type} value={o.type}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="bp-tax-value" className="text-xs font-medium text-text-secondary">ID</label>
              <input
                id="bp-tax-value"
                className={selectCls}
                value={taxValue}
                onChange={(e) => setTaxValue(e.target.value)}
                maxLength={40}
                autoComplete="off"
                placeholder={state.taxIdTypes.find((o) => o.type === taxType)?.example ?? ''}
              />
            </div>
            <Button
              size="sm"
              loading={busy}
              disabled={!taxType || taxValue.trim().length < 4}
              disabledReason="Choose a type and enter the ID."
              onClick={() => void run(async () => { const s = await addTaxId(taxType, taxValue); setTaxValue(''); return s; }, 'Tax ID saved.')}
            >
              Add
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
