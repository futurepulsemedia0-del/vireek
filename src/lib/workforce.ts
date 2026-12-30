/** Pure rules for /dashboard/workforce: who holds which credential, built from HR documents. */
import { documentState, type DocType, type DocumentState, type EmployeeLite, type HrDocument } from '@/lib/hrOnboarding';

export const CREDENTIAL_TYPES = ['license', 'certification', 'insurance'] as const satisfies readonly DocType[];
export type CredentialType = (typeof CREDENTIAL_TYPES)[number];
export type CellState = DocumentState | 'missing';

export interface Cell { state: CellState; expiresOn: string | null }
export interface MatrixRow { employee: EmployeeLite; cells: Record<CredentialType, Cell> }

// A valid renewal must outrank the expired copy it replaces; a lapsed credential outranks a bare request.
const RANK: Record<DocumentState, number> = { verified: 5, received: 4, expiring: 3, expired: 2, requested: 1 };

export function bestCell(docs: readonly HrDocument[], today: string): Cell {
  let best: Cell = { state: 'missing', expiresOn: null };
  let rank = 0;
  for (const doc of docs) {
    const state = documentState(doc, today);
    const later = RANK[state] === rank && (doc.expires_on ?? '9999') > (best.expiresOn ?? '9999');
    if (RANK[state] > rank || later) {
      best = { state, expiresOn: doc.expires_on };
      rank = RANK[state];
    }
  }
  return best;
}

export function buildMatrix(employees: readonly EmployeeLite[], documents: readonly HrDocument[], today: string): MatrixRow[] {
  const byKey = new Map<string, HrDocument[]>();
  for (const d of documents) {
    const key = `${d.employee_id}:${d.doc_type}`;
    const list = byKey.get(key);
    if (list) list.push(d);
    else byKey.set(key, [d]);
  }
  return employees
    .filter((e) => e.active)
    .map((employee) => ({
      employee,
      cells: Object.fromEntries(
        CREDENTIAL_TYPES.map((type) => [type, bestCell(byKey.get(`${employee.id}:${type}`) ?? [], today)]),
      ) as Record<CredentialType, Cell>,
    }));
}

/** A row needs attention when something on file is lapsed or about to lapse. "Missing" is not assumed to be required. */
export const needsAttention = (row: MatrixRow): boolean =>
  CREDENTIAL_TYPES.some((t) => row.cells[t].state === 'expired' || row.cells[t].state === 'expiring');

export function summarizeMatrix(rows: readonly MatrixRow[]) {
  const count = (state: CellState) =>
    rows.reduce((n, r) => n + CREDENTIAL_TYPES.filter((t) => r.cells[t].state === state).length, 0);
  return { people: rows.length, expired: count('expired'), expiring: count('expiring'), requested: count('requested') };
}
