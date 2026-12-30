import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { reactI18nextMock } from '@/test/i18nMock';
import { HeaderTryMenu } from '@/components/header/HeaderTryMenu';

vi.mock('react-i18next', () => reactI18nextMock);

function Harness() {
  const [open, setOpen] = useState(false);
  return <HeaderTryMenu open={open} onOpenChange={setOpen} />;
}

const setup = () => {
  render(
    <MemoryRouter>
      <Harness />
      <p>outside</p>
    </MemoryRouter>,
  );
  return screen.getByRole('button', { name: 'tryMenu.button' });
};

describe('HeaderTryMenu', () => {
  it('is closed until the button is pressed', () => {
    const button = setup();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/login', '/signup', '/demo']);
  });

  it('closes on Escape and returns focus to the button', () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('closes on an outside press and after choosing a link', () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('link', { name: /cta\.login/ }));
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});
