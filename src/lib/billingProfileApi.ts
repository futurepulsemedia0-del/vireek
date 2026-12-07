// src/lib/billingProfileApi.ts
//
// Thin client for the `billing-profile` edge function (preferred subscription currency, invoice language, B2B tax IDs).
// The server re-validates everything; this file only shapes requests and parses responses defensively.
import { supabase } from '@/lib/supabase';

export class BillingProfileError extends Error {
  constructor(message: string, readonly code?: string, readonly forbidden = false) {
    super(message);
  }
}

export interface TaxIdRow { id: string; type: string; value: string; status: string }
export interface TaxIdTypeOption { type: string; label: string; example: string }

export interface BillingProfileState {
  offeredCurrencies: string[];
  preferredCurrency: string | null;
  /** Stripe locks a customer to the currency of their first subscription/invoice. */
  lockedCurrency: string | null;
  invoiceLocale: string | null;
  taxIds: TaxIdRow[];
  maxTaxIds: number;
  taxIdTypes: TaxIdTypeOption[];
  automaticTaxEnabled: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export function parseBillingProfile(raw: unknown): BillingProfileState | null {
  if (!isObj(raw) || !Array.isArray(raw.offeredCurrencies)) return null;
  const taxIds: TaxIdRow[] = [];
  for (const t of Array.isArray(raw.taxIds) ? raw.taxIds : []) {
    if (isObj(t) && typeof t.id === 'string' && typeof t.type === 'string' && typeof t.value === 'string') {
      taxIds.push({ id: t.id, type: t.type, value: t.value, status: typeof t.status === 'string' ? t.status : 'unavailable' });
    }
  }
  const types: TaxIdTypeOption[] = [];
  for (const t of Array.isArray(raw.taxIdTypes) ? raw.taxIdTypes : []) {
    if (isObj(t) && typeof t.type === 'string' && typeof t.label === 'string') types.push({ type: t.type, label: t.label, example: typeof t.example === 'string' ? t.example : '' });
  }
  return {
    offeredCurrencies: raw.offeredCurrencies.filter((c): c is string => typeof c === 'string'),
    preferredCurrency: strOrNull(raw.preferredCurrency),
    lockedCurrency: strOrNull(raw.lockedCurrency),
    invoiceLocale: strOrNull(raw.invoiceLocale),
    taxIds,
    maxTaxIds: typeof raw.maxTaxIds === 'number' ? raw.maxTaxIds : 5,
    taxIdTypes: types,
    automaticTaxEnabled: raw.automaticTaxEnabled === true,
  };
}

/** supabase-js hides non-2xx bodies inside error.context (a Response): read it so people see the real reason. */
async function toError(error: unknown): Promise<BillingProfileError> {
  const context = (error as { context?: unknown } | null)?.context;
  if (typeof Response !== 'undefined' && context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: string; code?: string };
      if (body?.error) return new BillingProfileError(body.error, body.code, context.status === 403);
    } catch {
      /* generic message below */
    }
  }
  return new BillingProfileError(error instanceof Error && error.message ? error.message : 'Could not reach billing. Please try again.');
}

async function call(body: Record<string, unknown>): Promise<BillingProfileState> {
  const { data, error } = await supabase.functions.invoke('billing-profile', { body });
  if (error) throw await toError(error);
  const parsed = parseBillingProfile(data);
  if (!parsed) throw new BillingProfileError('Unexpected response from billing.');
  return parsed;
}

export const fetchBillingProfile = () => call({ action: 'state' });
export const saveBillingPreferences = (p: { currency?: string; language?: string }) => call({ action: 'set_preferences', ...p });
export const addTaxId = (type: string, value: string) => call({ action: 'add_tax_id', type, value });
export const removeTaxId = (id: string) => call({ action: 'remove_tax_id', id });
