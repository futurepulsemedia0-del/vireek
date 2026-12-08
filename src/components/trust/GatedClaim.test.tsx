import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { GatedClaimText, GatedPillar } from '@/components/trust/GatedClaim';
import { IN_PROGRESS_FALLBACK } from '@/lib/trust/claimGate';
import type { Claim } from '@/lib/trust/claims';

afterEach(cleanup);

const NOW = new Date('2026-12-06T12:00:00Z');
const TITLE = 'Encryption in transit and at rest';
const BODY = 'All traffic runs over TLS.';
const entry = (o: Partial<Claim> = {}): Claim => ({
  id: 'security.encryption', category: 'security', statement: 'Register wording.', status: 'verified', kind: 'fact',
  evidence: { label: 'Security whitepaper', href: '/security/whitepaper' }, reviewedOn: '2026-12-01', owner: 'owner-a', ...o,
});
const reg = (c?: Claim): Record<string, Claim> => (c ? { [c.id]: c } : {});

describe('GatedPillar', () => {
  it('renders the approved copy, the evidence link and no status badge for a live claim', () => {
    render(<GatedPillar title={TITLE} body={BODY} now={NOW} claims={reg(entry())} />);
    expect(screen.getByRole('heading', { level: 3, name: TITLE })).toBeInTheDocument();
    expect(screen.getByText(BODY)).toHaveAttribute('data-claim-state', 'live');
    expect(screen.getByRole('link', { name: 'Security whitepaper' })).toHaveAttribute('href', '/security/whitepaper');
    expect(screen.queryByText('In progress')).not.toBeInTheDocument();
  });

  it('hides an EXPIRED claim: neutral heading, fallback wording, in-progress badge, no evidence link', () => {
    render(<GatedPillar title={TITLE} body={BODY} now={NOW} claims={reg(entry({ reviewedOn: '2025-01-01' }))} />);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText(BODY)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Encryption' })).toBeInTheDocument();
    expect(screen.getByText(IN_PROGRESS_FALLBACK)).toHaveAttribute('data-claim-state', 'not-live');
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('hides a claim whose register entry is MISSING', () => {
    render(<GatedPillar title={TITLE} body={BODY} now={NOW} claims={reg()} />);
    expect(screen.queryByText(BODY)).not.toBeInTheDocument();
    expect(screen.getByText(IN_PROGRESS_FALLBACK)).toBeInTheDocument();
    expect(screen.getByText('In progress')).toBeInTheDocument();
  });

  it('hides a verified claim that has no evidence link', () => {
    render(<GatedPillar title={TITLE} body={BODY} now={NOW} claims={reg(entry({ evidence: undefined }))} />);
    expect(screen.queryByText(BODY)).not.toBeInTheDocument();
  });

  it('shows the register wording for an in-progress entry', () => {
    render(<GatedPillar title={TITLE} body={BODY} now={NOW} claims={reg(entry({ status: 'in_progress', statement: 'Evidence is being compiled.' }))} />);
    expect(screen.getByText('Evidence is being compiled.')).toBeInTheDocument();
    expect(screen.queryByText(BODY)).not.toBeInTheDocument();
  });

  it('fails closed for a pillar title that is not mapped to a register entry', () => {
    render(<GatedPillar title="Military-grade everything" body="Unmapped claim body." now={NOW} claims={reg(entry())} />);
    expect(screen.queryByText('Unmapped claim body.')).not.toBeInTheDocument();
    expect(screen.queryByText('Military-grade everything')).not.toBeInTheDocument();
    expect(screen.getByText(IN_PROGRESS_FALLBACK)).toBeInTheDocument();
  });
});

describe('GatedClaimText', () => {
  it('shows the register statement and its own status badge for a planned claim', () => {
    const planned = entry({ id: 'security.pentest', status: 'planned', statement: 'A penetration test is planned.' });
    render(<GatedClaimText id="security.pentest" now={NOW} claims={reg(planned)} />);
    expect(screen.getByText('A penetration test is planned.')).toHaveAttribute('data-claim-state', 'not-live');
    expect(screen.getByText('Planned')).toBeInTheDocument();
  });

  it('falls back to the register statement when live and no copy is passed', () => {
    render(<GatedClaimText id="security.encryption" now={NOW} claims={reg(entry())} />);
    expect(screen.getByText('Register wording.')).toHaveAttribute('data-claim-state', 'live');
  });
});
