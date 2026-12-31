import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PlatformConsolePage } from './PlatformConsolePage';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { WEBHOOK_EVENTS } from '../../supabase/functions/api-v1/contract';

describe('PlatformConsolePage', () => {
  it('shows sign-in links and every contract webhook event', () => {
    render(<AccessibilityProvider><MemoryRouter><PlatformConsolePage /></MemoryRouter></AccessibilityProvider>);
    expect(screen.getByRole('link', { name: 'Sign in to your account' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
    for (const e of WEBHOOK_EVENTS) expect(screen.getByText(e.description)).toBeInTheDocument();
  });
});
