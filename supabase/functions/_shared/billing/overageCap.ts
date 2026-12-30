// Decides, before the AI answers, whether the owner's overage cap is reached.
// A capped call is forwarded to a person, never dropped. Fails open: any doubt means the AI answers.

export interface CapInput {
  maxOverageMinutes: number | null;
  used: number;
  included: number;
  bonus: number;
  forwardingNumber: string | null;
  callerNumber: string | null;
  priorityNumbers: readonly (string | null | undefined)[];
}

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function shouldForwardForCap(i: CapInput): boolean {
  if (i.maxOverageMinutes === null || i.included <= 0) return false; // no cap, or unlimited plan
  if (digits(i.forwardingNumber).length < 8) return false;
  const caller = digits(i.callerNumber);
  if (caller && (caller === digits(i.forwardingNumber) || i.priorityNumbers.some((n) => digits(n) === caller))) return false;
  const overage = i.used - i.included - Math.max(0, i.bonus);
  return overage > 0 && overage >= i.maxOverageMinutes;
}

interface Query { select(c: string): { eq(k: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown }> } } }

export async function overageCapReached(
  db: { from(table: string): unknown },
  userId: string,
  call: Pick<CapInput, "forwardingNumber" | "callerNumber" | "priorityNumbers">,
  timeoutMs = 800,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = async () => {
    const one = (table: string, cols: string, key: string) => (db.from(table) as Query).select(cols).eq(key, userId).maybeSingle();
    const [cap, profile] = await Promise.all([
      one("overage_caps", "max_overage_minutes", "account_id"),
      one("profiles", "minutes_used_this_month,minutes_included,bonus_minutes", "id"),
    ]);
    const c = cap.data as { max_overage_minutes: number } | null;
    const p = profile.data as { minutes_used_this_month: number | null; minutes_included: number | null; bonus_minutes: number | null } | null;
    if (!c || !p) return false;
    return shouldForwardForCap({
      ...call,
      maxOverageMinutes: c.max_overage_minutes,
      used: p.minutes_used_this_month ?? 0,
      included: p.minutes_included ?? 0,
      bonus: p.bonus_minutes ?? 0,
    });
  };
  try {
    const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
    return await Promise.race([read(), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
