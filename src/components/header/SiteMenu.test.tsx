import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SiteMenu } from './SiteMenu';

vi.mock('react-i18next', async (load) => ({
  ...(await load<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/components/ThemeSegmentedControl', () => ({ ThemeSegmentedControl: () => null }));

function setup(signedIn: boolean) {
  const onClose = vi.fn();
  const onNavigate = vi.fn();
  const { container } = render(
    <MemoryRouter>
      <SiteMenu signedIn={signedIn} onClose={onClose} onNavigate={onNavigate} />
    </MemoryRouter>,
  );
  return { onClose, onNavigate, dock: within(container.querySelector<HTMLElement>('.vm-dock')!) };
}

describe('SiteMenu action bar', () => {
  it('shows sign-up and log-in to guests', () => {
    const { dock, onNavigate } = setup(false);
    expect(dock.getByRole('link', { name: 'cta.startFreeTrial' })).toHaveAttribute('href', '/signup');
    fireEvent.click(dock.getByRole('link', { name: 'cta.login' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('shows only the dashboard link to signed-in users', () => {
    const { dock } = setup(true);
    expect(dock.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(dock.queryByRole('link', { name: 'cta.login' })).not.toBeInTheDocument();
  });

  it('closes from the close button', () => {
    const { onClose } = setup(false);
    fireEvent.click(screen.getByRole('button', { name: 'menu.close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
