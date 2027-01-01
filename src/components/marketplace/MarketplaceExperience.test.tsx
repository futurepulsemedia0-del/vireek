// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MarketplaceExperience } from './MarketplaceExperience';

const setup = () => render(<MemoryRouter><MarketplaceExperience /></MemoryRouter>);
afterEach(cleanup);

describe('MarketplaceExperience', () => {
  it('filters by search and reports an empty result', () => {
    setup();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz' } });
    expect(screen.getByRole('status').textContent).toContain('No app matches');
  });

  it('builds a stack that links to the dashboard', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add Jobber to your stack' }));
    expect(screen.getByRole('link', { name: 'Set up in dashboard' }).getAttribute('href'))
      .toBe('/dashboard/integrations');
  });

  it('opens and closes app details', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'View details for Jobber' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
