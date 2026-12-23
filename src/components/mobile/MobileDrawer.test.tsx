import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileDrawer } from './MobileDrawer';

afterEach(cleanup);

function setup() {
  const onClose = vi.fn();
  const view = render(
    <MobileDrawer label="Main navigation" isRtl={false} onClose={onClose}>
      <button type="button">Item</button>
    </MobileDrawer>,
  );
  return { onClose, ...view };
}

describe('MobileDrawer', () => {
  it('is a named modal dialog that takes focus and locks page scroll', () => {
    const { unmount } = setup();
    const dialog = screen.getByRole('dialog', { name: 'Main navigation' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe('hidden');
    unmount();
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('closes on Escape and on a scrim tap', () => {
    const { onClose } = setup();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Item' }), { key: 'Escape' });
    fireEvent.click(screen.getByTestId('mobile-drawer-scrim'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
