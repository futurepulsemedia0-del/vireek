import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeveloperHubPage } from './DeveloperHubPage';

const auth = { isOwner: true, permissions: { can_manage_security: true }, profile: { id: 'o1' }, user: { id: 'o1' } };
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en', dir: () => 'ltr' } }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useFeatureFlag', () => ({ useFeatureFlags: () => ({ isEnabled: () => true }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/security/StepUpProvider', () => ({ useStepUp: () => ({ withStepUp: (f: () => unknown) => f() }) }));
vi.mock('@/components/agent-marketplace/InstallDialog', () => ({ InstallDialog: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/components/agent-marketplace/PublisherPanel', () => ({ PublisherPanel: () => null }));

const open = (tab = '') => render(<MemoryRouter initialEntries={[`/x${tab}`]}><DeveloperHubPage /></MemoryRouter>);

describe('DeveloperHubPage', () => {
  beforeEach(() => { auth.isOwner = true; auth.permissions.can_manage_security = true; });

  it('shows the owner every tab', () => {
    open('?tab=docs');
    for (const name of ['API keys', 'Webhooks', 'Audit']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('hides owner and security tabs from staff, even by URL', () => {
    auth.isOwner = false;
    auth.permissions.can_manage_security = false;
    open('?tab=keys');
    for (const name of ['API keys', 'Webhooks', 'Audit', 'Installed']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByRole('button', { name: 'Discover' })).toHaveAttribute('aria-current', 'page');
  });
});
