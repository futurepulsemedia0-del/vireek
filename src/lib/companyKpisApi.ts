import { supabase } from '@/lib/supabase';
import { parseKpiCosts, parseKpiEvents, type CostSummary, type ParsedEvents } from '@/lib/companyKpis';

export class CompanyKpisError extends Error {
  constructor(message: string, readonly forbidden = false) {
    super(message);
  }
}

/** Both RPCs re-check is_vireek_staff(auth.uid()) inside the database; the route guard is only UX. */
export async function fetchKpiEvents(): Promise<ParsedEvents> {
  const { data, error } = await supabase.rpc('staff_company_kpi_events');
  if (error) throw new CompanyKpisError(error.message, error.code === '42501');
  const parsed = parseKpiEvents(data);
  if (!parsed) throw new CompanyKpisError('Unexpected response from the subscription ledger.');
  if (parsed.truncated) {
    // Refuse rather than compute from a partial ledger: MRR, churn and conversion would all be silently wrong.
    throw new CompanyKpisError(`The subscription ledger has ${parsed.total.toLocaleString('en-US')} events, above the ${parsed.cap?.toLocaleString('en-US') ?? 'safety'} cap for in-browser KPIs. Aggregate it in the database before using this page.`);
  }
  return parsed;
}

/** `month` is "YYYY-MM". Returns null when the cost ledger answers with an unexpected shape. */
export async function fetchKpiCosts(month: string): Promise<CostSummary | null> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new CompanyKpisError('Invalid month.');
  const { data, error } = await supabase.rpc('staff_company_kpi_costs', { p_month: `${month}-01` });
  if (error) throw new CompanyKpisError(error.message, error.code === '42501');
  return parseKpiCosts(data);
}
