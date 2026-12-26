import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/appOrigin', () => ({ ENABLED_HOSTS: new Set(['app']) }));
vi.mock('@/lib/push', () => ({ getPushState: async () => 'unsubscribed', unsubscribeFromPush: vi.fn() }));

import { AppMovePage } from './AppMovePage';

const original = window.location;
const assign = vi.fn();

beforeEach(() => {
  localStorage.clear();
  assign.mockClear();
  Object.defineProperty(window, 'location', { configurable: true, value: { hostname: 'vireek.com', protocol: 'https:', assign } });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: original });
});

describe('AppMovePage', () => {
  it('offers the new address when nothing is waiting', async () => {
    render(<AppMovePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open app.vireek.com' }));
    expect(assign).toHaveBeenCalledWith('https://app.vireek.com/dashboard');
  });

  it('requires a confirmation before leaving unsent work behind', async () => {
    localStorage.setItem('vireek.safety.queue.v1', '[1,2]');
    render(<AppMovePage />);
    expect(await screen.findByText('Unsent changes on this device: 2')).toBeTruthy();
    const anyway = screen.getByRole('button', { name: 'Move anyway', hidden: true });
    fireEvent.click(anyway);
    expect(assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { hidden: true }));
    fireEvent.click(anyway);
    expect(assign).toHaveBeenCalledWith('https://app.vireek.com/dashboard');
  });
});
