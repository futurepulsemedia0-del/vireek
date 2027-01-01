import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { MARKETPLACE_LISTINGS } from '@/lib/marketplace';
import { MarketplaceExplorer } from './MarketplaceExplorer';

const setup = () => {
  render(<MemoryRouter><MarketplaceExplorer /></MemoryRouter>);
  return within(screen.getByRole('region', { name: 'All apps' }));
};
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });

describe('MarketplaceExplorer', () => {
  it('lists every listing', () => {
    expect(setup().getAllByRole('listitem')).toHaveLength(MARKETPLACE_LISTINGS.length);
  });
  it('filters by search and links to the detail page', () => {
    const list = setup();
    search('jobber');
    expect(list.getByRole('link').getAttribute('href')).toBe('/integrations/jobber');
  });
  it('marks apps without a live status as coming soon', () => {
    const list = setup();
    search('hubspot');
    expect(list.getByText('Coming soon')).toBeTruthy();
  });
  it('explains an empty result', () => {
    const list = setup();
    search('zzzz');
    expect(list.getByRole('status').textContent).toContain('No apps match');
  });
});
