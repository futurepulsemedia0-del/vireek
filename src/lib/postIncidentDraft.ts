// Client-side mirror of the database rules for post-incident summaries
// (supabase/migrations/20290313000100_status_postmortems.sql). The database is the authority; this only lets
// staff see the problem before they press Publish. Keep the patterns in sync with status_postmortem_text_ok().

export interface PostIncidentDraft { summary: string; rootCause: string; customerImpact: string; followUps: string }

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const LONG_DIGITS = /[0-9][0-9 ().-]{8,}[0-9]/;
const LINK = /(https?:\/\/|www\.)/i;

export function publicSafetyProblem(text: string): string | null {
  if (EMAIL.test(text)) return 'contains an email address';
  if (UUID.test(text)) return 'contains an internal id';
  if (LONG_DIGITS.test(text)) return 'contains a long number (phone or account number)';
  if (LINK.test(text)) return 'contains a link';
  return null;
}

/** Problems that make the draft impossible to SAVE. */
export function saveProblems(d: PostIncidentDraft): string[] {
  const out: string[] = [];
  if (d.summary.trim() === '') out.push('Write a summary first.');
  if (d.summary.length > 1500) out.push('Summary is longer than 1500 characters.');
  if (d.rootCause.length > 2000) out.push('Root cause is longer than 2000 characters.');
  if (d.customerImpact.length > 1500) out.push('Customer impact is longer than 1500 characters.');
  if (d.followUps.length > 2000) out.push('Follow-ups are longer than 2000 characters.');
  return out;
}

/** Extra problems that block PUBLISHING (public page). */
export function publishProblems(d: PostIncidentDraft, incident: { status: string; impact: string }, isLastEditor: boolean): string[] {
  const out = [...saveProblems(d)];
  if (d.summary.trim().length < 20) out.push('Summary needs at least 20 characters.');
  if (d.rootCause.trim().length < 20) out.push('Root cause needs at least 20 characters.');
  if (d.customerImpact.trim().length < 10) out.push('Customer impact needs at least 10 characters.');
  for (const [label, text] of [['Summary', d.summary], ['Root cause', d.rootCause], ['Customer impact', d.customerImpact], ['Follow-ups', d.followUps]] as const) {
    const p = publicSafetyProblem(text);
    if (p) out.push(`${label} ${p}.`);
  }
  if (incident.status !== 'resolved') out.push('The incident must be resolved first.');
  if (incident.impact === 'major' && isLastEditor) out.push('A major incident summary must be published by someone other than its last editor.');
  return out;
}
