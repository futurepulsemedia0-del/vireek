// Extracts the proof-of-acceptance Stripe stored on a Mandate (time, IP, user agent) for our evidence row.
// Never throws: a failed lookup must not block the customer's plan activation (our own consent record already exists).
export async function mandateAcceptance(
  _secretKey: string,
  mandateId: string | null,
  fetchMandate: (id: string) => Promise<any>,
): Promise<Record<string, unknown> | null> {
  if (!mandateId || !/^mandate_[A-Za-z0-9_]+$/.test(mandateId)) return null;
  try {
    const m = await fetchMandate(mandateId);
    const a = m?.customer_acceptance;
    if (!a) return null;
    return {
      type: typeof a.type === "string" ? a.type : null,
      accepted_at: Number.isFinite(a.accepted_at) ? new Date(Number(a.accepted_at) * 1000).toISOString() : null,
      ip_address: typeof a.online?.ip_address === "string" ? a.online.ip_address.slice(0, 64) : null,
      user_agent: typeof a.online?.user_agent === "string" ? a.online.user_agent.slice(0, 512) : null,
    };
  } catch {
    return null;
  }
}
