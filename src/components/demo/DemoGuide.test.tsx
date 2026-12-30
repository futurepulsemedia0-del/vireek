import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AGENDA, DemoGuide, FAQ } from '@/components/demo/DemoGuide';

describe('DemoGuide', () => {
  it('keeps the agenda equal to the 30-minute slot', () => {
    expect(AGENDA.reduce((sum, s) => sum + s.minutes, 0)).toBe(30);
  });

  it('renders every question and links back to the calendar and signup', () => {
    render(<MemoryRouter><DemoGuide /></MemoryRouter>);
    for (const item of FAQ) expect(screen.getByText(item.q)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose a demo time' })).toHaveAttribute('href', '#book');
    expect(screen.getByRole('link', { name: 'Start a free trial' })).toHaveAttribute('href', '/signup');
  });
});
