import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GettingStartedCard } from './GettingStartedCard';

// Vitest globals are off in this project, so RTL's auto-cleanup isn't registered.
afterEach(cleanup);

const mocks = vi.hoisted(() => ({ useGettingStarted: vi.fn(), setDismissed: vi.fn() }));
vi.mock('@/hooks/useGettingStarted', () => ({ useGettingStarted: mocks.useGettingStarted }));

function state(over: Record<string, unknown> = {}) {
  return {
    status: 'ready',
    summary: { done: 2, total: 5, pct: 40, complete: false, next: { title: 'Connect your phone number', cta: 'Connect', href: '/dashboard/phone-numbers' } },
    progress: { checklistDismissed: false, tourCompleted: false, skipped: [] },
    setDismissed: mocks.setDismissed,
    ...over,
  };
}

function renderCard() {
  return render(
    <MemoryRouter>
      <GettingStartedCard />
    </MemoryRouter>,
  );
}

describe('GettingStartedCard', () => {
  it('renders progress and the next step without crashing', () => {
    mocks.useGettingStarted.mockReturnValue(state());
    renderCard();
    expect(screen.getByText(/2 of 5 done/)).toBeTruthy();
    expect(screen.getByText(/Connect your phone number/)).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  });

  it('hides the card when setup is complete', () => {
    mocks.useGettingStarted.mockReturnValue(state({ summary: { done: 5, total: 5, pct: 100, complete: true, next: null } }));
    renderCard();
    expect(screen.queryByLabelText('Setup progress')).toBeNull();
  });

  it('hides the card when the checklist was dismissed or loading failed', () => {
    mocks.useGettingStarted.mockReturnValue(state({ progress: { checklistDismissed: true, tourCompleted: false, skipped: [] } }));
    const first = renderCard();
    expect(first.container.querySelector('section')).toBeNull();
    first.unmount();
    mocks.useGettingStarted.mockReturnValue(state({ status: 'error' }));
    const second = renderCard();
    expect(second.container.querySelector('section')).toBeNull();
  });

  it('dismisses the checklist from the close button', () => {
    mocks.useGettingStarted.mockReturnValue(state());
    renderCard();
    fireEvent.click(screen.getByLabelText('Hide setup checklist'));
    expect(mocks.setDismissed).toHaveBeenCalledWith(true);
  });
});
