import { describe, expect, it } from 'vitest';
import { hubStatus } from './hubStatus';

describe('hubStatus', () => {
  it('never upgrades a certification that is not held', () => {
    for (const id of ['cert.soc2', 'cert.iso27001', 'cert.hipaa', 'cert.pci']) expect(hubStatus(id)).toBe('not_held');
  });
  it('downgrades a verified claim once its review is stale', () => {
    expect(hubStatus('sla.uptime-commitment', new Date('2099-01-01'))).toBe('in_progress');
  });
});
