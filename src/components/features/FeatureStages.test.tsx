import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { FeatureStages } from './FeatureStages';

const categories = [
  { icon: Zap, label: 'Calls', tagline: 'a', features: [{ icon: Zap, title: 'Answering', body: 'picks up', href: '/features/x' }] },
  { icon: Zap, label: 'CRM', tagline: 'b', features: [{ icon: Zap, title: 'Sync', body: 'records' }] },
];
const setup = () => render(<MemoryRouter><FeatureStages categories={categories} /></MemoryRouter>);
const search = (value: string) => fireEvent.change(screen.getByLabelText('Search features'), { target: { value } });

describe('FeatureStages', () => {
  it('shows every stage with its detail link', () => {
    setup();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
    expect(screen.getByRole('link', { name: /learn more about answering/i }).getAttribute('href')).toBe('/features/x');
  });
  it('filters by text and reports an empty result', () => {
    setup();
    search('records');
    expect(screen.queryByRole('heading', { name: 'Calls' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'CRM' })).toBeTruthy();
    search('zzz');
    expect(screen.getByText(/nothing matches/i)).toBeTruthy();
  });
});
