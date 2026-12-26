// Pure helpers for the access-review reminder e-mail (no Deno/npm imports so node:test can load this file).

export interface ClaimedReminder {
  period_year: number;
  period_quarter: number;
  due_at: string;
  days_overdue: number;
  claimed_at: string;
  previous_reminded_at: string | null;
}

/** Defensive parse of the RPC result: anything unexpected means "nothing to send". */
export function parseClaim(raw: unknown): ClaimedReminder | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const year = Number(r.period_year);
  const quarter = Number(r.period_quarter);
  if (!Number.isInteger(year) || !Number.isInteger(quarter) || quarter < 1 || quarter > 4) return null;
  if (typeof r.due_at !== 'string' || typeof r.claimed_at !== 'string') return null;
  return {
    period_year: year,
    period_quarter: quarter,
    due_at: r.due_at,
    days_overdue: Math.max(0, Number(r.days_overdue) || 0),
    claimed_at: r.claimed_at,
    previous_reminded_at: typeof r.previous_reminded_at === 'string' ? r.previous_reminded_at : null,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function buildReminder(c: ClaimedReminder, appUrl: string, consoleUrl = ''): { subject: string; html: string; text: string } {
  const period = `Q${c.period_quarter} ${c.period_year}`;
  const link = consoleUrl
    ? `${consoleUrl.replace(/\/+$/, '')}/access-review`
    : `${appUrl.replace(/\/+$/, '')}/staff/access-review`;
  const due = c.due_at.slice(0, 10);
  const subject = `Access review overdue: ${period}`;
  // No personal data, counts or names: the e-mail only points at the staff page.
  const text = `The ${period} access review was due on ${due} and has not been signed off (${c.days_overdue} day(s) overdue).\nOpen the review: ${link}\nThis reminder repeats until the review is signed off.`;
  const html = `<p>The <strong>${esc(period)}</strong> access review was due on ${esc(due)} and has not been signed off (${c.days_overdue} day(s) overdue).</p><p><a href="${esc(link)}">Open the access review</a></p><p>This reminder repeats until the review is signed off.</p>`;
  return { subject, html, text };
}
