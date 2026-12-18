import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthShell, type AuthVariant } from './AuthParts';

const mq = vi.hoisted(() => ({ desktop: true }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => mq.desktop }));

class Obs {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Obs);
  vi.stubGlobal('ResizeObserver', Obs);
  vi.stubGlobal('requestAnimationFrame', () => 0);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Regression: a prop named `motion` once shadowed framer-motion's `motion`, crashing every auth page (React #130).
describe('AuthShell', () => {
  it.each(['quiet', 'topo', 'sky', 'tide', 'story'] as AuthVariant[])('renders the %s variant on desktop and mobile', (v) => {
    for (const desktop of [true, false]) {
      mq.desktop = desktop;
      expect(() =>
        render(
          <MemoryRouter>
            <AuthShell variant={v} loop>
              <p>form</p>
            </AuthShell>
          </MemoryRouter>,
        ),
      ).not.toThrow();
      cleanup();
    }
  });

  it('desktop login (topo) mounts the contour panel (static fallback when WebGL is missing, as in jsdom), not the sign-up scene', () => {
    mq.desktop = true;
    const { container, queryByLabelText } = render(
      <MemoryRouter>
        <AuthShell variant="topo">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-testid="auth-topo"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="auth-tide"]')).toBeNull();
    // jsdom has no WebGL → the panel degrades to the static glow and shows no pause control (nothing moves)
    expect(container.querySelector('[data-testid="auth-topo"]')?.hasAttribute('data-fallback')).toBe(true);
    expect(queryByLabelText(/pause|play/i)).toBeNull();
  });

  it("the legacy 'sky' variant is an alias of 'topo' (no clouds anymore)", () => {
    mq.desktop = true;
    const { container } = render(
      <MemoryRouter>
        <AuthShell variant="sky">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-testid="auth-topo"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="auth-sky"]')).toBeNull();
  });

  it('desktop sign-up keeps its own scene and never gets the contour panel', () => {
    mq.desktop = true;
    const { container } = render(
      <MemoryRouter>
        <AuthShell variant="tide">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-testid="auth-tide"]')).not.toBeNull();
    expect(container.querySelector('[data-testid^="auth-topo"]')).toBeNull();
  });

  it('phones / tablets: login gets the faint contour map behind the form, sign-up does not', () => {
    mq.desktop = false;
    const login = render(
      <MemoryRouter>
        <AuthShell variant="topo">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(login.container.querySelector('[data-testid="auth-topo-ambient"]')).not.toBeNull();
    expect(login.container.querySelector('.vk-panel')).toBeNull();
    login.unmount();
    const signup = render(
      <MemoryRouter>
        <AuthShell variant="tide">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(signup.container.querySelector('[data-testid^="auth-topo"]')).toBeNull();
  });

  it('mobile layout has no side panel and shows the mark above the form', () => {
    mq.desktop = false;
    const { container } = render(
      <MemoryRouter>
        <AuthShell variant="tide">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.querySelector('.vk-panel')).toBeNull();
    expect(container.querySelector('.vk-markslot svg')).not.toBeNull();
  });
});
