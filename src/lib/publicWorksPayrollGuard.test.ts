import { describe, expect, it } from 'vitest';
import { publicWorksWarningMessage, summarizePublicWorksHours } from './publicWorksPayrollGuard';

const flagged = new Set(['j1', 'j2']);
describe('summarizePublicWorksHours', () => {
  it('counts only flagged jobs with positive hours and tolerates string numerics', () => {
    const s = summarizePublicWorksHours(
      [
        { employee_id: 'a', job_id: 'j1', regular_hours: '8', overtime_hours: 2 },
        { employee_id: 'b', job_id: 'j2', regular_hours: 4, overtime_hours: null },
        { employee_id: 'a', job_id: 'j9', regular_hours: 8, overtime_hours: 0 },
        { employee_id: 'c', job_id: null, regular_hours: 8, overtime_hours: 0 },
        { employee_id: 'd', job_id: 'j1', regular_hours: 0, overtime_hours: 0 },
      ],
      flagged,
    );
    expect(s).toEqual({ jobCount: 2, employeeCount: 2, hours: 14 });
  });
  it('is empty without flagged jobs', () => {
    expect(summarizePublicWorksHours([{ employee_id: 'a', job_id: 'j1', regular_hours: 8, overtime_hours: 0 }], new Set())).toEqual({ jobCount: 0, employeeCount: 0, hours: 0 });
  });
});
describe('publicWorksWarningMessage', () => {
  it('stays silent with no public-works hours', () => {
    expect(publicWorksWarningMessage({ jobCount: 0, employeeCount: 0, hours: 0 })).toBeNull();
  });
  it('pluralises', () => {
    expect(publicWorksWarningMessage({ jobCount: 1, employeeCount: 1, hours: 8 })).toContain('1 public-works job (1 worker)');
    expect(publicWorksWarningMessage({ jobCount: 2, employeeCount: 3, hours: 8 })).toContain('2 public-works jobs (3 workers)');
  });
});
