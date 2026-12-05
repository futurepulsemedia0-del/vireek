import { supabase } from '@/lib/supabase';
import { describeHrError } from '@/lib/hrOnboardingApi';
import { FACTOR_SET_VERSION, normalizeReviews, sanitizeAnswers, type ClassificationDraft, type ClassificationReview } from '@/lib/hrClassification';

/**
 * Data access for the Classification tab of /dashboard/hr. OWNER ONLY: RLS (user_id = auth.uid() and
 * profiles.role = 'owner') is the real gate and clients have no write privileges on the table, so every write
 * goes through hr_record_classification_review(). Every query is also scoped to the owner id as a second guard.
 * Schema + rules: supabase/migrations/20290312000000_hr_worker_classification_reviews.sql.
 */

const REVIEW_COLUMNS = 'id, employee_id, recorded_status, basis_note, factor_set_version, factors, reviewed_on, next_review_due, created_at';

export interface ClassificationEmployee {
  id: string;
  full_name: string;
  active: boolean;
  /** Payroll treatment ('w2' | '1099') from employees.employment_type. Informational only. */
  employment_type: string | null;
}

export interface ClassificationData {
  employees: ClassificationEmployee[];
  reviews: ClassificationReview[];
}

export const EMPTY_CLASSIFICATION_DATA: ClassificationData = { employees: [], reviews: [] };

function normalizeEmployees(rows: unknown): ClassificationEmployee[] {
  if (!Array.isArray(rows)) return [];
  const out: ClassificationEmployee[] = [];
  for (const row of rows) {
    const r = row as Record<string, unknown> | null;
    const id = typeof r?.id === 'string' && r.id !== '' ? r.id : null;
    if (!id) continue;
    out.push({
      id,
      full_name: typeof r?.full_name === 'string' && r.full_name.trim() !== '' ? r.full_name : 'Unnamed employee',
      active: r?.active !== false,
      employment_type: typeof r?.employment_type === 'string' ? r.employment_type : null,
    });
  }
  return out;
}

export async function fetchClassificationData(ownerId: string): Promise<ClassificationData> {
  const [employees, reviews] = await Promise.all([
    supabase.from('employees').select('id, full_name, active, employment_type').eq('user_id', ownerId).order('full_name', { ascending: true }).limit(1000),
    supabase.from('hr_classification_reviews').select(REVIEW_COLUMNS).eq('user_id', ownerId).order('reviewed_on', { ascending: false }).limit(5000),
  ]);
  if (employees.error) throw employees.error;
  if (reviews.error) throw reviews.error;
  return { employees: normalizeEmployees(employees.data), reviews: normalizeReviews(reviews.data) };
}

/** Records one dated review. The draft must already have passed validateDraft(); the database re-checks everything. */
export async function recordClassificationReview(employeeId: string, draft: ClassificationDraft): Promise<string> {
  if (draft.status === '') throw new Error('Choose what the business has recorded.');
  const { data, error } = await supabase.rpc('hr_record_classification_review', {
    p_employee_id: employeeId,
    p_status: draft.status,
    p_basis: draft.basis.trim(),
    p_factors: sanitizeAnswers(draft.answers),
    p_reviewed_on: draft.reviewedOn,
    p_next_due: draft.nextDue,
    p_factor_set_version: FACTOR_SET_VERSION,
  });
  if (error) throw error;
  return typeof data === 'string' ? data : '';
}

/** Creates the in-app "review due" notifications (idempotent). A convenience: the tab always shows what is due. */
export async function notifyDueClassificationReviews(): Promise<void> {
  try {
    await supabase.rpc('hr_notify_due_classification_reviews');
  } catch {
    /* reminders are a convenience; the page itself always shows what is due */
  }
}

/** Plain-language error for a manager. Falls back to the shared HR messages. */
export function describeClassificationError(error: unknown): string {
  const e = (error && typeof error === 'object' ? error : {}) as { message?: unknown; details?: unknown };
  const text = `${typeof e.message === 'string' ? e.message : ''} ${typeof e.details === 'string' ? e.details : ''}`.toLowerCase();
  if (text.includes('hr_invalid_classification_status')) return 'Choose what the business has recorded.';
  if (text.includes('hr_basis_required')) return 'Write the basis for this record (up to 1,000 characters).';
  if (text.includes('hr_invalid_review_date')) return 'The review date must be today or within the past year.';
  if (text.includes('hr_invalid_next_review')) return 'The next review must be after this one and no more than a year away.';
  if (text.includes('hr_invalid_factors')) return 'The checklist answers were not accepted. Reload the page and try again.';
  if (text.includes('hr_class_review_immutable')) return 'Past reviews cannot be edited. Add a new review instead.';
  return describeHrError(error);
}
