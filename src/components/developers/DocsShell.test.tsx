import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));

import { DocsShell } from './DocsShell';
import { RequestPlayground } from './RequestPlayground';

afterEach(cleanup);

describe('DocsShell', () => {
  it('opens a menu and closes it with Escape', () => {
    render(<MemoryRouter initialEntries={['/docs']}><DocsShell sections={[['a', 'Alpha']]}>x</DocsShell></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Resources' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('toggles between request and sample response', () => {
    render(<RequestPlayground request="REQ" response="RES" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show sample response' }));
    expect(screen.getByText('RES')).toBeInTheDocument();
  });
});
