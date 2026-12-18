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
  it.each(['quiet', 'sky', 'tide', 'story'] as AuthVariant[])('renders the %s variant on desktop and mobile', (v) => {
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

  it('desktop film variants mount the ambient panel with a pause control', () => {
    mq.desktop = true;
    const { container, getByLabelText } = render(
      <MemoryRouter>
        <AuthShell variant="sky">
          <p>form</p>
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-testid="auth-sky"]')).not.toBeNull();
    expect(getByLabelText(/pause|play/i)).not.toBeNull();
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
