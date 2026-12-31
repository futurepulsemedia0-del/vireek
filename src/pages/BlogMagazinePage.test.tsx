import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { BlogMagazinePage } from './BlogMagazinePage';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/components/blog/NewsletterSignup', () => ({ NewsletterSignup: () => null }));

const open = (url: string) => render(<AccessibilityProvider><MemoryRouter initialEntries={[url]}><BlogMagazinePage /></MemoryRouter></AccessibilityProvider>);

describe('BlogMagazinePage', () => {
  it('loads more articles in the list', () => {
    open('/blog');
    expect(screen.getByRole('status').textContent).toMatch(/^Showing 8 of/);
    const buttons = screen.getAllByRole('button', { name: 'Load more' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(screen.getByRole('status').textContent).toMatch(/^Showing 16 of/);
  });

  it('shows an empty state for a search with no match', () => {
    open('/blog?q=zzzzqqq');
    expect(screen.getByText('No articles found')).toBeTruthy();
  });
});
