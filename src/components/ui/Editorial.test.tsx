import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HairlineRows, LeadSplit } from './Editorial';

describe('Editorial', () => {
  it('shows an empty state instead of sample rows', () => {
    render(<HairlineRows rows={[]} />);
    expect(screen.getByText('Nothing here yet.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('renders each row with its title', () => {
    render(<HairlineRows rows={[{ title: 'First', body: 'One' }, { title: 'Second', body: 'Two' }]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 3, name: 'Second' })).toBeTruthy();
  });

  it('renders the lead as a level 2 heading', () => {
    render(<LeadSplit lead="A lead">Body</LeadSplit>);
    expect(screen.getByRole('heading', { level: 2, name: 'A lead' })).toBeTruthy();
  });
});
