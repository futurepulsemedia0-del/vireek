import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ value: null as object | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ session: session.value, loading: false }) }));
vi.mock('@/lib/appOrigin', () => ({ ENABLED_HOSTS: new Set(['app']), APEX_REDIRECT_ON: true }));
vi.mock('@/lib/native/platform', () => ({ isNative: () => false }));

import { HostGate } from './HostGate';

const original = window.location;
const replace = vi.fn();

function at(hostname: string, path: string, state?: unknown) {
  Object.defineProperty(window, 'location', { configurable: true, value: { hostname, protocol: 'http:', replace, assign: vi.fn() } });
  return render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
      <HostGate>
        <Routes>
          <Route path="*" element={<p>page content</p>} />
        </Routes>
      </HostGate>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  replace.mockClear();
  session.value = null;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: original });
});

describe('HostGate', () => {
  it('moves a signed-in route from vireek.com, keeping the query', async () => {
    at('vireek.com', '/dashboard/jobs?x=1');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://app.vireek.com/dashboard/jobs?x=1'));
    expect(screen.queryByText('page content')).toBeNull();
  });

  it('stays while this browser holds unsent work', async () => {
    localStorage.setItem('vireek.safety.queue.v1', JSON.stringify([{ kind: 'duress' }]));
    at('vireek.com', '/tech');
    expect(await screen.findByText('page content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(document.cookie).toContain('vk_apex_hold=1');
  });

  it('keeps sign-in on vireek.com for an interactive public page', () => {
    at('vireek.com', '/login', { from: '/roadmap' });
    expect(screen.getByText('page content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends public pages opened inside the app back to vireek.com', async () => {
    at('app.vireek.com', '/pricing');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://vireek.com/pricing'));
  });

  it.each(['localhost', 'preview.vercel.app', 'shop.acme.com'])('does nothing on %s', (host) => {
    at(host, '/dashboard');
    expect(screen.getByText('page content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('explains the second sign-in on the new address', async () => {
    at('app.vireek.com', '/login');
    expect(await screen.findByText('This is your dashboard’s new address')).toBeTruthy();
  });
});
