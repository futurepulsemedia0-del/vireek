import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactI18nextMock } from '@/test/i18nMock';
import { SETTINGS_REGISTRY } from '@/lib/settings/registry';
import { resolveAccess } from '@/lib/settings/access';

vi.mock('react-i18next', () => reactI18nextMock);
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/consent/engine', () => ({ openConsentPreferences: vi.fn() }));
vi.mock('@/lib/uiEvents', () => ({ openAccessibilityCenter: vi.fn() }));

type Auth = { isOwner: boolean; permissions: Record<string, boolean> };
let auth: Auth = { isOwner: true, permissions: {} };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));

import { SettingsHubPage } from './SettingsHubPage';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
function renderHub() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/settings']}>
      <Routes>
        <Route path="/dashboard/settings" element={<SettingsHubPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}
const hrefs = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href'));

beforeEach(() => {
  auth = { isOwner: true, permissions: {} };
});

describe('SettingsHubPage', () => {
  it('owner: every registry page is a link, grouped under Personal and Organization', () => {
    renderHub();
    expect(new Set(hrefs())).toEqual(new Set(SETTINGS_REGISTRY.map((x) => x.route)));
    expect(screen.getByRole('heading', { name: 'Personal' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Organization' })).toBeInTheDocument();
    expect(screen.queryByText('Settings Center')).not.toBeInTheDocument();
  });

  it('technician: sees only personal pages, no organization section, no org links', () => {
    auth = { isOwner: false, permissions: { can_view_all_jobs: true } };
    renderHub();
    expect(screen.queryByRole('heading', { name: 'Organization' })).not.toBeInTheDocument();
    const expected = SETTINGS_REGISTRY.filter((x) => resolveAccess(x, auth).state === 'allowed').map((x) => x.route);
    expect(new Set(hrefs())).toEqual(new Set(expected));
    expect(hrefs()).not.toContain('/dashboard/settings/branding');
    expect(hrefs()).not.toContain('/dashboard/settings/api-keys');
  });

  it('manager: owner-only rows stay visible, are not links, and say why', () => {
    auth = { isOwner: false, permissions: { can_edit_business_profile: true } };
    renderHub();
    expect(hrefs()).toContain('/dashboard/settings/branding');
    expect(hrefs()).not.toContain('/dashboard/settings/api-keys');
    const row = screen.getByText('API keys').closest('li')!;
    expect(row).toHaveAttribute('aria-disabled', 'true');
    expect(within(row).getByText('Only Owners can change this.')).toBeInTheDocument();
    // job quality gate is owner-only inside the page, so the hub must not offer it as open
    expect(hrefs()).not.toContain('/dashboard/job-quality-gate');
  });

  it('search finds a setting and Enter opens the best match', () => {
    renderHub();
    const box = screen.getByRole('searchbox', { name: 'Search settings' });
    fireEvent.change(box, { target: { value: 'password' } });
    expect(screen.getByRole('status')).toHaveTextContent('settings found');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard/settings/security');
  });

  it('search: no match shows a message; Enter does nothing; Escape clears', () => {
    renderHub();
    const box = screen.getByRole('searchbox', { name: 'Search settings' });
    fireEvent.change(box, { target: { value: 'zzqxv' } });
    expect(screen.getByRole('status')).toHaveTextContent('No settings match that search.');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(box).toHaveValue('');
  });

  it('Enter never opens a locked result', () => {
    auth = { isOwner: false, permissions: { can_edit_business_profile: true } };
    renderHub();
    const box = screen.getByRole('searchbox', { name: 'Search settings' });
    fireEvent.change(box, { target: { value: 'api key' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });
});
