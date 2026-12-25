import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mode = vi.fn(() => 'off');
vi.mock('@/lib/portalHost', () => ({ currentPortalMode: () => mode(), isOnPortalHost: () => mode() === 'on-portal' }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('@/components/system/UpdatePrompt', () => ({ UpdatePrompt: () => null }));
vi.mock('@/components/system/NetworkStatusStrip', () => ({ NetworkStatusStrip: () => null }));

import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { PortalHostGate } from './PortalHostGate';

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
      <AccessibilityProvider>
        <PortalHostGate>
          <p>existing app</p>
        </PortalHostGate>
      </AccessibilityProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );

describe('PortalHostGate', () => {
  it('is transparent while off', () => {
    mode.mockReturnValue('off');
    renderAt('/portal/abc');
    expect(screen.getByText('existing app')).toBeInTheDocument();
  });

  it('shows the neutral home at the portal root', async () => {
    mode.mockReturnValue('on-portal');
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Open your secure link' })).toBeInTheDocument();
    expect(screen.queryByText('existing app')).not.toBeInTheDocument();
  });

  it('keeps a damaged token link on this host', async () => {
    mode.mockReturnValue('on-portal');
    renderAt('/quote/abc/extra');
    expect(await screen.findByRole('heading', { name: 'This link is not valid' })).toBeInTheDocument();
  });
});
