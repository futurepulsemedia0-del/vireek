import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AfterHoursWindowEditor } from './AfterHoursWindowEditor';
import { createRule } from '@/lib/callRouting';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('AfterHoursWindowEditor', () => {
  it('renders nothing for non-hours rules', () => {
    const { container } = render(<AfterHoursWindowEditor rule={createRule('emergency')} onChange={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('enabling the limit creates a default weeknight window', () => {
    const onChange = vi.fn();
    render(<AfterHoursWindowEditor rule={createRule('hours')} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].window).toEqual({ days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '18:00', to: '22:00' });
  });

  it('disabling the limit clears the window', () => {
    const onChange = vi.fn();
    const rule = { ...createRule('hours'), window: { days: ['mon' as const], from: '18:00', to: '22:00' } };
    render(<AfterHoursWindowEditor rule={rule} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange.mock.calls[0][0].window).toBeNull();
  });

  it('shows an accessible alert when no day is selected', () => {
    const rule = { ...createRule('hours'), window: { days: [], from: '18:00', to: '22:00' } };
    render(<AfterHoursWindowEditor rule={rule} onChange={() => {}} />);
    expect(screen.getByRole('alert').textContent).toMatch(/day/i);
  });

  it('toggles a day without touching the times', () => {
    const onChange = vi.fn();
    const rule = { ...createRule('hours'), window: { days: ['mon' as const], from: '18:00', to: '22:00' } };
    render(<AfterHoursWindowEditor rule={rule} onChange={onChange} />);
    const pressed = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'false');
    fireEvent.click(pressed[0]);
    const next = onChange.mock.calls[0][0].window;
    expect(next.days).toHaveLength(2);
    expect([next.from, next.to]).toEqual(['18:00', '22:00']);
  });
});
